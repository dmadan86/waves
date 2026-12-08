/**
 * RevenueCat (`react-native-purchases`), the native half of billing.
 *
 * Configured with a public SDK key from the build's env
 * (`EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`). A
 * build with no key never touches the SDK: `purchasesAvailable()` is false,
 * the paywall stays hidden and nothing can be bought — the same as before
 * billing existed.
 *
 * The RevenueCat app user id is the Waves profile id (`session.user.id`), so
 * the webhook can write `subscriptions` for the right person: the SDK is
 * configured with it at sign-in, `Purchases.logIn` switches it when another
 * account signs in, and `Purchases.logOut` on sign-out.
 *
 * What the SDK says about the person (CustomerInfo) is for display only. The
 * server's answer comes from `subscriptions`, written by the webhook.
 */

import { useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import Purchases, {
  PRODUCT_CATEGORY,
  PRORATION_MODE,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesOffering,
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from 'react-native-purchases';

import { PlanTier } from '@waves/core';

import { COMPANY_SLOT_PRODUCT_IDS } from './companySlots';
import { reportHandled } from './observability';
import { activeProductId, revenueCatApiKey, selectOffering, tierFromCustomerInfo } from './pricing';

const API_KEY = revenueCatApiKey(
  Platform.OS,
  {
    ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
    android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
    preview: process.env.EXPO_PUBLIC_REVENUECAT_PREVIEW_KEY,
  },
  __DEV__,
);

/** True when this build can sell anything at all. */
export function purchasesAvailable(): boolean {
  return API_KEY !== null;
}

// --- Who RevenueCat thinks is signed in ------------------------------------

let configured = false;
let currentUser: string | null = null;
let queue: Promise<void> = Promise.resolve();
/** The account the app last asked for, so a failed setup can be retried. */
let wanted: string | null = null;
let watching = false;

/**
 * Ask again each time the app comes back to the front. For the account
 * RevenueCat already has this does nothing; after a setup or switch that
 * failed (no network at launch, say), it is the retry.
 */
function watchForeground(): void {
  if (watching) return;
  watching = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncPurchasesUser(wanted);
  });
}

interface EntitlementSnapshot {
  readonly tier: PlanTier;
  readonly info: CustomerInfo | null;
  /** True until CustomerInfo has been read once for the signed-in account. */
  readonly loading: boolean;
}

const SIGNED_OUT: EntitlementSnapshot = { tier: PlanTier.Free, info: null, loading: false };
let snapshot: EntitlementSnapshot = SIGNED_OUT;
const listeners = new Set<() => void>();

function publish(next: EntitlementSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function accept(info: CustomerInfo): void {
  publish({ tier: tierFromCustomerInfo(info), info, loading: false });
}

async function readCustomerInfo(): Promise<void> {
  try {
    accept(await Purchases.getCustomerInfo());
  } catch (error) {
    publish({ ...snapshot, loading: false });
    reportHandled(error, 'purchases.getCustomerInfo');
  }
}

/**
 * Point RevenueCat at the signed-in profile (or at nobody). Serialised, so a
 * fast sign-out/sign-in cannot interleave a logOut with the next logIn.
 */
export function syncPurchasesUser(profileId: string | null): Promise<void> {
  if (!API_KEY) return Promise.resolve();
  const key = API_KEY;
  wanted = profileId;
  watchForeground();
  queue = queue.then(async () => {
    try {
      if (!configured) {
        // Nothing to set up for a signed-out launch: purchases need an account.
        if (!profileId) return;
        Purchases.configure({ apiKey: key, appUserID: profileId });
        Purchases.addCustomerInfoUpdateListener(accept);
        configured = true;
        currentUser = profileId;
        publish({ tier: PlanTier.Free, info: null, loading: true });
        await readCustomerInfo();
        return;
      }
      if (profileId === currentUser) return;
      if (profileId) {
        publish({ tier: PlanTier.Free, info: null, loading: true });
        const { customerInfo } = await Purchases.logIn(profileId);
        currentUser = profileId;
        accept(customerInfo);
      } else {
        currentUser = null;
        publish(SIGNED_OUT);
        await Purchases.logOut();
      }
    } catch (error) {
      reportHandled(error, 'purchases.syncUser');
      // Don't leave the paywall spinning; the next sync retries (currentUser is unchanged).
      publish({ ...snapshot, loading: false });
    }
  });
  return queue;
}

// --- Reading it from React ---------------------------------------------------

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The tier RevenueCat reports for this account, live. Display only. */
export function useCustomerTier(): EntitlementSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** Re-read CustomerInfo, e.g. on pull-to-refresh. */
export async function refreshCustomerInfo(): Promise<void> {
  if (!configured) return;
  await readCustomerInfo();
}

// --- Buying ------------------------------------------------------------------

/** The offering the paywall shows: RevenueCat's current one, else 'default'. See `selectOffering`. */
export async function loadOffering(): Promise<PurchasesOffering | null> {
  if (!configured) return null;
  const offerings = await Purchases.getOfferings();
  return selectOffering(offerings);
}

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'pending';

/**
 * Buy one package. On Android, an existing (Pro, or legacy Plus) subscription is replaced
 * (upgrade/downgrade in place) rather than stacked; on iOS the subscription
 * group does that by itself.
 */
export async function purchase(pkg: PurchasesPackage): Promise<PurchaseOutcome> {
  const current = activeProductId(snapshot.info);
  const target = pkg.product.identifier.split(':')[0];
  const change =
    Platform.OS === 'android' && current && current !== target
      ? {
          oldProductIdentifier: current,
          prorationMode: PRORATION_MODE.IMMEDIATE_WITH_TIME_PRORATION,
        }
      : null;
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg, null, change);
    accept(customerInfo);
    return 'purchased';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw error;
  }
}

/** Store ids of the paid credit packs; the number is the credits they hold. */
export const CREDIT_PACK_IDS = ['credits_50', 'credits_200', 'credits_500'] as const;

/** The credit packs the store actually sells; empty when none are set up (the section stays hidden). */
export async function loadCreditPacks(): Promise<PurchasesStoreProduct[]> {
  if (!configured) return [];
  try {
    const found = await Purchases.getProducts(
      [...CREDIT_PACK_IDS],
      PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    );
    return CREDIT_PACK_IDS.flatMap((id) => found.filter((p) => p.identifier.split(':')[0] === id));
  } catch (error) {
    reportHandled(error, 'purchases.creditPacks');
    return [];
  }
}

// shortcut: granting needs the revenuecat-webhook to credit the balance (credit_ledger) for these
// products; until that exists the store would charge without crediting, so the packs only show
// when the store returns them (no store products, no section).
export async function buyCreditPack(product: PurchasesStoreProduct): Promise<PurchaseOutcome> {
  try {
    await Purchases.purchaseStoreProduct(product);
    return 'purchased';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw error;
  }
}

/** Store ids of the company storage packs (monthly subscriptions): 1 GB and 5 GB. */
export const COMPANY_STORAGE_PACK_IDS = [
  'waves_company_storage_1gb',
  'waves_company_storage_5gb',
] as const;

/** The packs the store actually sells; empty until the products exist (the Buy button stays hidden). */
export async function loadCompanyStoragePacks(): Promise<PurchasesStoreProduct[]> {
  if (!configured) return [];
  try {
    const found = await Purchases.getProducts(
      [...COMPANY_STORAGE_PACK_IDS],
      PRODUCT_CATEGORY.SUBSCRIPTION,
    );
    return COMPANY_STORAGE_PACK_IDS.flatMap((id) =>
      found.filter((p) => p.identifier.split(':')[0] === id),
    );
  } catch (error) {
    reportHandled(error, 'purchases.companyStoragePacks');
    return [];
  }
}

/** True while this store account has a pack subscription running (for some company). */
export function hasActiveCompanyStoragePack(): boolean {
  return (snapshot.info?.activeSubscriptions ?? []).some((id) =>
    (COMPANY_STORAGE_PACK_IDS as readonly string[]).includes(id.split(':')[0]!),
  );
}

/**
 * Buy a pack for one company. The company id travels as a subscriber attribute, which
 * revenuecat-webhook reads to set that company's quota. One pack per company: on Android a
 * different pack already held is replaced in place; iOS does that with the subscription group.
 */
export async function buyCompanyStoragePack(
  product: PurchasesStoreProduct,
  groupId: string,
): Promise<PurchaseOutcome> {
  try {
    await Purchases.setAttributes({ company_group_id: groupId });
    const target = product.identifier.split(':')[0];
    const current = (snapshot.info?.activeSubscriptions ?? [])
      .map((id) => id.split(':')[0])
      .find((id) => id !== target && (COMPANY_STORAGE_PACK_IDS as readonly string[]).includes(id!));
    await Purchases.purchaseStoreProduct(
      product,
      Platform.OS === 'android' && current
        ? {
            oldProductIdentifier: current,
            prorationMode: PRORATION_MODE.IMMEDIATE_WITH_TIME_PRORATION,
          }
        : null,
    );
    return 'purchased';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw error;
  }
}

/**
 * The company-slot product to sell next: the first configured one this store account does not
 * already hold (a store allows one subscription per product). Null until the products exist.
 */
export async function loadCompanySlotProduct(): Promise<PurchasesStoreProduct | null> {
  if (!configured) return null;
  try {
    const held = new Set((snapshot.info?.activeSubscriptions ?? []).map((id) => id.split(':')[0]));
    const ids = COMPANY_SLOT_PRODUCT_IDS.filter((id) => !held.has(id));
    if (ids.length === 0) return null;
    const found = await Purchases.getProducts(ids, PRODUCT_CATEGORY.SUBSCRIPTION);
    return ids.flatMap((id) => found.filter((p) => p.identifier.split(':')[0] === id))[0] ?? null;
  } catch (error) {
    reportHandled(error, 'purchases.companySlot');
    return null;
  }
}

/** Buy one company slot. The server binds it to a company when that company is created or renewed. */
export async function buyCompanySlot(product: PurchasesStoreProduct): Promise<PurchaseOutcome> {
  try {
    await Purchases.purchaseStoreProduct(product);
    return 'purchased';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw error;
  }
}

/** Restore: re-reads the store account's purchases. Returns the tier it found. */
export async function restore(): Promise<PlanTier> {
  const info = await Purchases.restorePurchases();
  accept(info);
  return tierFromCustomerInfo(info);
}

// --- Managing it -------------------------------------------------------------

/** Google Play's own list of the account's subscriptions. */
const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

/**
 * True when RevenueCat sees a store subscription this person can change or
 * cancel. A plan granted by a promo code has nothing to manage in a store.
 */
export function hasStoreSubscription(info: CustomerInfo | null): boolean {
  return activeProductId(info) !== null;
}

/**
 * Open the store's page for changing or cancelling the plan: the App Store
 * sheet on iOS, Google Play's subscriptions page on Android.
 */
export async function manageSubscription(): Promise<void> {
  if (Platform.OS === 'ios') {
    await Purchases.showManageSubscriptions();
    return;
  }
  await Linking.openURL(snapshot.info?.managementURL ?? PLAY_SUBSCRIPTIONS_URL);
}
