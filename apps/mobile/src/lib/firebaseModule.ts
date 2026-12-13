/**
 * The one place `@react-native-firebase/auth` and `/app-check` are named.
 *
 * It is a **native module**, so importing it at the top of a file means an app
 * whose JavaScript was updated over the air, on a binary built before Firebase
 * was added, dies at *launch* — not on the phone screen, at launch, with nothing
 * local to catch it. So the require is lazy and wrapped in a check that cannot
 * throw, which is this repo's standing rule for anything native.
 *
 * It lives alone in a file for a second reason: a `require` cannot be
 * substituted by a test the way an import can, so the seam that lets the phone
 * flow be tested at all is exactly here — the module boundary. Everything above
 * it is ordinary JavaScript.
 */

/** What Firebase hands back between sending a code and checking it. */
export interface PhoneConfirmation {
  confirm(code: string): Promise<{ user: { getIdToken(): Promise<string> } } | null>;
}

export interface FirebaseUser {
  getIdToken(): Promise<string>;
}

export interface FirebaseAuth {
  (): {
    signInWithPhoneNumber(phone: string): Promise<PhoneConfirmation>;
    signOut(): Promise<void>;
    /** Fires when Firebase signs somebody in by itself (instant verification or SMS auto-retrieval). */
    onAuthStateChanged(listener: (user: FirebaseUser | null) => void): () => void;
    readonly currentUser: FirebaseUser | null;
  };
}

/** The module, or null on a build that has no Firebase in it. Never throws. */
export function loadFirebaseAuth(): FirebaseAuth | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('@react-native-firebase/auth') as {
      default?: FirebaseAuth;
      getAuth?: () => unknown;
      signInWithPhoneNumber?: (auth: unknown, phone: string) => Promise<PhoneConfirmation>;
      signOut?: (auth: unknown) => Promise<void>;
      onAuthStateChanged?: (
        auth: unknown,
        listener: (user: FirebaseUser | null) => void,
      ) => () => void;
    };
    // v22 onwards is modular, and v26 dropped the default export altogether:
    // reading only `default` made every build since the upgrade answer "no
    // phone sign-in here", hiding the phone door on every screen. The
    // functions are wrapped back into the one shape the callers use.
    const { getAuth, signInWithPhoneNumber, signOut, onAuthStateChanged } = loaded;
    if (
      typeof getAuth === 'function' &&
      typeof signInWithPhoneNumber === 'function' &&
      typeof signOut === 'function'
    ) {
      return () => {
        const auth = getAuth();
        // Tester builds only (EXPO_PUBLIC_PHONE_TEST_MODE=1): CI emulators fail Play Integrity, so
        // Firebase falls back to reCAPTCHA. This skips app verification; it works only for the
        // fictional numbers listed under "Phone numbers for testing", never for real ones.
        if (process.env.EXPO_PUBLIC_PHONE_TEST_MODE === '1') {
          const settings = (auth as { settings?: { appVerificationDisabledForTesting?: boolean } })
            .settings;
          if (settings) settings.appVerificationDisabledForTesting = true;
        }
        return {
          signInWithPhoneNumber: (phone: string) => signInWithPhoneNumber(auth, phone),
          signOut: () => signOut(auth),
          // Optional: without it the code is typed, as before.
          onAuthStateChanged: (listener) =>
            typeof onAuthStateChanged === 'function'
              ? onAuthStateChanged(auth, listener)
              : () => undefined,
          get currentUser() {
            return (auth as { currentUser: FirebaseUser | null }).currentUser;
          },
        };
      };
    }
    // An older binary's namespaced module.
    return loaded.default ?? null;
  } catch {
    return null;
  }
}

/**
 * What App Check needs from the two modules that set it up.
 *
 * Typed structurally rather than imported, for the same reason as everything
 * above: naming the package in a type position is still naming the package, and
 * a build without it must not so much as reach for the name.
 */
export interface FirebaseAppCheck {
  getApp: () => unknown;
  initializeAppCheck: (
    app: unknown,
    options: {
      provider: {
        providerOptions: {
          android: { provider: 'debug' | 'playIntegrity' };
          apple: { provider: 'debug' | 'appAttestWithDeviceCheckFallback' };
        };
      };
      isTokenAutoRefreshEnabled: boolean;
    },
  ) => Promise<unknown>;
  /** A single-use token for server calls that must not be replayed. */
  getLimitedUseToken?: (appCheck: unknown) => Promise<{ token: string }>;
}

/**
 * The App Check pieces, or null on a build without them. Never throws.
 *
 * Two requires rather than one because the app handle and the initialiser live
 * in different packages, and either can be missing independently — an older
 * binary has `/app` (phone sign-in has needed it since it shipped) but no
 * `/app-check`. Returning null unless *both* are present is what keeps that
 * build running instead of dying on a property of undefined.
 */
export function loadFirebaseAppCheck(): FirebaseAppCheck | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require('@react-native-firebase/app') as { getApp?: () => unknown };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const check = require('@react-native-firebase/app-check') as {
      initializeAppCheck?: FirebaseAppCheck['initializeAppCheck'];
      getLimitedUseToken?: FirebaseAppCheck['getLimitedUseToken'];
    };
    if (typeof app.getApp !== 'function' || typeof check.initializeAppCheck !== 'function') {
      return null;
    }
    return {
      getApp: app.getApp,
      initializeAppCheck: check.initializeAppCheck,
      getLimitedUseToken: check.getLimitedUseToken,
    };
  } catch {
    return null;
  }
}
