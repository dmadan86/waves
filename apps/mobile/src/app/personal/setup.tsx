/**
 * "Set up Personal": one screen, one question at a time, swapped in place under
 * a progress bar. Every answer is saved as it is given (see `lib/personalSetup`),
 * so leaving midway loses nothing, and every step can be skipped. The last
 * thing on the screen is the reveal: what comes in, what is fixed, what is free.
 */
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { budgetStep, format, money, type CurrencyCode } from '@waves/core';
import {
  AmountField,
  Button,
  Card,
  ChipRow,
  directionalIcon,
  iconSize,
  Row,
  Screen,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { BillRow, OptionGrid, WalletIllustration } from '@/components/personal/SetupParts';
import { StepHeader } from '@/components/wealth/parts';
import { DayStepper } from '@/components/RepeatPicker';
import { todayIso, useUpsertPersonalRecord, usePersonalLedger } from '@/data/personal';
import { deviceCountry, fill, plural, useStrings, type UiStrings } from '@/i18n';
import { useAuth, useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { setOverlayBusy } from '@/lib/firstRun';
import { dismissPersonalIntro } from '@/lib/onboardingSeen';
import {
  BILL_ICON,
  EAT_ICON,
  EATEN_EACH_ICON,
  HOME_ICON,
  INCOME_ICON,
  LOAN_ICON,
  SAVINGS_ICON,
  STEP_ICON,
  YES_NO_ICON,
  type IconName,
} from '@/lib/wizardIcons';
import {
  answersToRecords,
  BILL_IDS,
  eatOutMonthly,
  eatOutPresets,
  regionHint,
  rememberSetup,
  SETUP_STEPS,
  setupDailyPace,
  setupSummary,
  setupAmountChanged,
  setupPrefillForUntouched,
  setupPrefill,
  type BillAnswer,
  type BillId,
  type EatFreq,
  type EmiAnswer,
  type HomeKind,
  type IncomeKind,
  type LoanKind,
  type SavingsBand,
  type SetupAnswers,
  type SetupContext,
  type SetupStep,
} from '@/lib/personalSetup';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

type S = UiStrings['personalSetup'];
type PlainKey = { [K in keyof S]: S[K] extends string ? K : never }[keyof S];
/** Goes back one question; null on the first. Read by `Shell` so no step has to pass it on. */
const BackContext = createContext<(() => void) | null>(null);

/** A step with sub-questions registers how to go back inside itself, so Back never skips them. */
const InnerBackContext = createContext<(fn: (() => void) | null) => void>(() => {});

function useInnerBack(fn: (() => void) | null): void {
  const register = useContext(InnerBackContext);
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  const active = fn !== null;
  useEffect(() => {
    if (!active) return;
    register(() => latest.current?.());
    return () => register(null);
  }, [active, register]);
}

type Save = (step: SetupStep, answers: SetupAnswers, savings?: SavingsBand) => Promise<void>;

interface StepProps {
  s: S;
  region: string | null;
  currency: CurrencyCode;
  locale: string;
  save: Save;
  skip: () => void;
  /** Income minus fixed bills so far, for the cap's starting figure. */
  free: bigint;
  incomePrefill?: { kind: IncomeKind; amount: bigint; day: number } | null;
  homePrefill?: { kind: HomeKind | null; amount: bigint; day: number } | null;
  billPrefill?: BillAnswer[];
}

function Shell({
  s,
  title,
  subtitle,
  index,
  total,
  onSkip,
  onContinue,
  continueDisabled,
  children,
  privateLine,
  icon,
  art,
}: {
  s: S;
  title: string;
  subtitle?: string;
  index: number;
  total: number;
  onSkip?: () => void;
  /** The primary action; a pick only marks an answer, this moves on. */
  onContinue?: () => void;
  continueDisabled?: boolean;
  children: ReactNode;
  privateLine?: boolean;
  icon: IconName;
  art?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const back = useContext(BackContext);
  // Setup lives under the tab bar: its bottom buttons must sit above it.
  const clearance = useTabBarClearance();
  return (
    <Screen>
      <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md, flex: 1 }}>
        <Row style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.sm }}>
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.back}
              hitSlop={10}
              onPress={back}
            >
              <Ionicons
                name={directionalIcon('arrow-back')}
                size={iconSize.md}
                color={theme.color.textMuted}
              />
            </Pressable>
          ) : null}
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={fill(s.stepOf, { n: index + 1, total })}
            accessibilityValue={{ min: 0, max: total, now: index + 1 }}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 3,
              flexDirection: 'row',
              backgroundColor: theme.color.surfaceMuted,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${((index + 1) / total) * 100}%`,
                backgroundColor: theme.color.brand,
              }}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
            hitSlop={10}
            onPress={() => router.back()}
          >
            <Ionicons name="close" size={iconSize.md} color={theme.color.textMuted} />
          </Pressable>
        </Row>
        {/* The step header stays put; the question and answers scroll beneath it. */}
        <StepHeader icon={icon} label={fill(s.stepOf, { n: index + 1, total })} />
        {/* The keyboard lifts the answers and the pinned Continue bar, as on Add vehicle, so an
            amount being typed stays in view. */}
        <KeyboardAvoidingView style={{ flex: 1, gap: theme.spacing.md }} behavior="padding">
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.spacing.md, paddingBottom: theme.spacing.md }}
          >
            {art}
            <View style={{ gap: theme.spacing.xs }}>
              <Text variant="title" accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? (
                <Text variant="body" tone="muted">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {children}
          </ScrollView>
          {privateLine ? (
            <Row style={{ alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xs }}>
              <Ionicons name="lock-closed-outline" size={14} color={theme.color.textMuted} />
              <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
                {s.privateLine}
              </Text>
            </Row>
          ) : null}
          <View style={{ paddingBottom: clearance + theme.spacing.lg }}>
            {onSkip ? <Button fullWidth label={s.skip} variant="ghost" onPress={onSkip} /> : null}
            {onContinue ? (
              <Button
                fullWidth
                label={s.cont}
                disabled={continueDisabled}
                onPress={onContinue}
                icon={
                  <Ionicons
                    name={directionalIcon('arrow-forward')}
                    size={iconSize.md}
                    color={theme.color.onButtonPrimary}
                  />
                }
              />
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Screen>
  );
}

function Stepper({
  s,
  currency,
  value,
  onChange,
}: {
  s: S;
  currency: CurrencyCode;
  value: bigint;
  onChange: (v: bigint) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const step = budgetStep(value, currency);
  const disc = (icon: 'remove' | 'add', label: string, next: bigint, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => onChange(next)}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.surfaceMuted,
        opacity: off ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={iconSize.md} color={theme.color.text} />
    </Pressable>
  );
  const asMoney = (v: bigint): string => format(money(v, currency));
  return (
    <Row
      style={{ alignItems: 'center', justifyContent: 'space-between' }}
      accessibilityLabel={s.amountLabel}
    >
      {disc(
        'remove',
        fill(t.personal.lowerLimit, { amount: asMoney(step) }),
        value - step,
        value <= 0n,
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <AmountField currency={currency} value={value} onChange={onChange} />
      </View>
      {disc('add', fill(t.personal.raiseLimit, { amount: asMoney(step) }), value + step, false)}
    </Row>
  );
}

function AmountDay({
  s,
  currency,
  amount,
  day,
  onAmount,
  onDay,
  children,
}: {
  s: S;
  currency: CurrencyCode;
  amount: bigint;
  day: number;
  onAmount: (v: bigint) => void;
  onDay: (v: number) => void;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Card style={{ gap: theme.spacing.md }}>
      <Stepper s={s} currency={currency} value={amount} onChange={onAmount} />
      <DayStepper label={s.dayLabel} value={day} min={1} max={31} onChange={onDay} />
      {children}
    </Card>
  );
}

function IncomeStep({ s, currency, save, skip, index, total, incomePrefill }: StepProps & Pos) {
  const [kind, setKind] = useState<IncomeKind | null>(incomePrefill?.kind ?? null);
  const [picked, setPicked] = useState<IncomeKind | 'none' | null>(incomePrefill?.kind ?? null);
  const [amount, setAmount] = useState(incomePrefill?.amount ?? 0n);
  const [day, setDay] = useState(incomePrefill?.day ?? 1);
  const touched = useRef(false);
  useInnerBack(
    kind
      ? () => {
          touched.current = true;
          setKind(null);
        }
      : null,
  );
  useEffect(() => {
    const next = setupPrefillForUntouched(null, incomePrefill, touched.current);
    if (next) {
      setKind(next.kind);
      setPicked(next.kind);
      setAmount(next.amount);
      setDay(next.day);
    }
  }, [incomePrefill]);
  if (!kind) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.income}
        title={s.incomeQ}
        subtitle={s.incomeSub}
        art={<WalletIllustration />}
        index={index}
        total={total}
        onSkip={skip}
        privateLine
        continueDisabled={!picked}
        onContinue={() => {
          if (!picked) return;
          if (picked === 'none') {
            void save('income', { income: { kind: 'none', amount: 0n, day: 1 } });
            return;
          }
          touched.current = true;
          setKind(picked);
        }}
      >
        <OptionGrid<IncomeKind | 'none'>
          value={picked}
          onChange={(v) => {
            touched.current = true;
            setPicked(v);
          }}
          options={[
            { value: 'salary', label: s.incomeSalary, icon: INCOME_ICON.salary },
            { value: 'business', label: s.incomeBusiness, icon: INCOME_ICON.business },
            { value: 'freelance', label: s.incomeFreelance, icon: INCOME_ICON.freelance },
            { value: 'pension', label: s.incomePension, icon: INCOME_ICON.pension },
            { value: 'none', label: s.incomeNone, icon: INCOME_ICON.none },
          ]}
        />
      </Shell>
    );
  }
  return (
    <Shell
      s={s}
      icon={STEP_ICON.income}
      title={s.incomeDetailsQ}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={amount <= 0n}
      onContinue={() => void save('income', { income: { kind, amount, day } })}
    >
      <AmountDay
        s={s}
        currency={currency}
        amount={amount}
        day={day}
        onAmount={(v) => {
          touched.current = true;
          setAmount(v);
        }}
        onDay={(v) => {
          touched.current = true;
          setDay(v);
        }}
      />
    </Shell>
  );
}

function HomeStep({ s, region, currency, save, skip, index, total, homePrefill }: StepProps & Pos) {
  const [kind, setKind] = useState<HomeKind | null>(homePrefill?.kind ?? null);
  const [picked, setPicked] = useState<HomeKind | 'none' | null>(homePrefill?.kind ?? null);
  const [amount, setAmount] = useState(homePrefill?.amount ?? 0n);
  const [day, setDay] = useState(homePrefill?.day ?? 1);
  const touched = useRef(false);
  useInnerBack(
    kind
      ? () => {
          touched.current = true;
          setKind(null);
        }
      : null,
  );
  useEffect(() => {
    const next = setupPrefillForUntouched(null, homePrefill, touched.current);
    if (next) {
      setKind(next.kind);
      setPicked(next.kind);
      setAmount(next.amount);
      setDay(next.day);
    }
  }, [homePrefill]);
  if (!kind) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.home}
        title={s.homeQ}
        index={index}
        total={total}
        onSkip={skip}
        continueDisabled={!picked}
        onContinue={() => {
          if (!picked) return;
          if (picked === 'none') {
            void save('home', { home: { kind: 'none', amount: 0n, day: 1 } });
            return;
          }
          touched.current = true;
          setKind(picked);
        }}
      >
        <OptionGrid<HomeKind | 'none'>
          value={picked}
          onChange={(v) => {
            touched.current = true;
            setPicked(v);
          }}
          options={[
            { value: 'rent', label: s.homeRent, icon: HOME_ICON.rent },
            {
              value: 'home_loan',
              icon: HOME_ICON.home_loan,
              label: `${s.homeEmi}${regionHint('homeLoan', region)
                .map((key) => ` · ${s[key]}`)
                .join('')}`,
            },
            { value: 'none', label: s.homeNone, icon: HOME_ICON.none },
          ]}
        />
      </Shell>
    );
  }
  return (
    <Shell
      s={s}
      icon={STEP_ICON.home}
      title={s.homeDetailsQ}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={amount <= 0n}
      onContinue={() => void save('home', { home: { kind, amount, day } })}
    >
      <AmountDay
        s={s}
        currency={currency}
        amount={amount}
        day={day}
        onAmount={(v) => {
          touched.current = true;
          setAmount(v);
        }}
        onDay={(v) => {
          touched.current = true;
          setDay(v);
        }}
      />
    </Shell>
  );
}

const newBill = (id: BillId): BillAnswer => ({ id, amount: 0n, day: 5 });

/** Every bill is a row from the start; delete the ones that do not apply, add them back below. */
function BillsStep({
  s,
  region,
  currency,
  save,
  skip,
  index,
  total,
  billPrefill = [],
}: StepProps & Pos) {
  const theme = useTheme();
  const [rows, setRows] = useState<BillAnswer[]>(
    billPrefill.length ? billPrefill : BILL_IDS.map(newBill),
  );
  const [adding, setAdding] = useState(false);
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current && billPrefill.length) setRows(billPrefill);
  }, [billPrefill]);
  const name = (id: BillId): string => {
    const hintId =
      id === 'building_fees'
        ? 'buildingFees'
        : id === 'household_help'
          ? 'householdHelp'
          : id === 'investment_contribution'
            ? 'investmentContribution'
            : null;
    const hints = hintId ? regionHint(hintId, region).map((key) => s[key]) : [];
    return [s[BILL_LABEL[id]], ...hints].join(' · ');
  };
  const patch = (id: BillId, change: Partial<BillAnswer>): void => {
    touched.current = true;
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...change } : x)));
  };
  const missing = BILL_IDS.filter((id) => !rows.some((r) => r.id === id));
  return (
    <Shell
      s={s}
      icon={STEP_ICON.bills}
      title={s.billsDetailsQ}
      subtitle={s.billsSub}
      index={index}
      total={total}
      onSkip={skip}
      onContinue={() => void save('bills', { bills: rows })}
    >
      {rows.map((row) => (
        <BillRow
          key={row.id}
          name={name(row.id)}
          icon={BILL_ICON[row.id]}
          tintIndex={BILL_IDS.indexOf(row.id)}
          currency={currency}
          amount={row.amount}
          day={row.day}
          dayLabel={s.dayLabel}
          amountLabel={s.amountLabel}
          removeLabel={fill(s.removeBill, { name: name(row.id) })}
          onAmount={(amount) => patch(row.id, { amount })}
          onDay={(day) => patch(row.id, { day })}
          onRemove={() => {
            touched.current = true;
            setRows((r) => r.filter((x) => x.id !== row.id));
          }}
        />
      ))}
      <Button
        fullWidth
        variant="secondary"
        label={s.addExpense}
        disabled={!missing.length}
        icon={<Ionicons name="add" size={iconSize.md} color={theme.color.text} />}
        onPress={() => setAdding((a) => !a)}
      />
      {adding && missing.length ? (
        <ChipRow
          wrap
          variant="brand"
          onCard
          value=""
          options={missing.map((id) => ({ value: id, label: name(id) }))}
          onChange={(id) => {
            touched.current = true;
            setRows((r) => [...r, newBill(id as BillId)]);
            setAdding(missing.length > 1);
          }}
        />
      ) : null}
    </Shell>
  );
}

const MONTH_CHOICES = ['6', '12', '24', '36', '60'];

function EmiStep({ s, region, currency, save, skip, index, total }: StepProps & Pos) {
  const [ask, setAsk] = useState(true);
  const [yes, setYes] = useState<'yes' | 'no' | null>(null);
  const [loan, setLoan] = useState<LoanKind | null>(null);
  const [draft, setDraft] = useState<EmiAnswer | null>(null);
  useInnerBack(draft ? () => setDraft(null) : !ask ? () => setAsk(true) : null);
  if (ask) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.emi}
        title={s.loanQ}
        index={index}
        total={total}
        onSkip={skip}
        continueDisabled={!yes}
        onContinue={() =>
          yes === 'no'
            ? void save('emi', { emi: { kind: 'none', emi: 0n, day: 1, monthsLeft: 1 } })
            : setAsk(false)
        }
      >
        <OptionGrid<'yes' | 'no'>
          value={yes}
          onChange={setYes}
          options={[
            { value: 'yes', label: s.yes, icon: YES_NO_ICON.yes },
            { value: 'no', label: s.no, icon: YES_NO_ICON.no },
          ]}
        />
      </Shell>
    );
  }
  if (!draft) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.emi}
        title={s.loanTypeQ}
        index={index}
        total={total}
        onSkip={skip}
        continueDisabled={!loan}
        onContinue={() => loan && setDraft({ kind: loan, emi: 0n, day: 5, monthsLeft: 12 })}
      >
        <OptionGrid<LoanKind>
          value={loan}
          onChange={setLoan}
          options={[
            { value: 'car', label: s.loanCar, icon: LOAN_ICON.car },
            { value: 'personal', label: s.loanPersonal, icon: LOAN_ICON.personal },
            {
              value: 'secured_other',
              icon: LOAN_ICON.secured_other,
              label: `${s.loanGold}${regionHint('securedOther', region)
                .map((key) => ` · ${s[key]}`)
                .join('')}`,
            },
            { value: 'education', label: s.loanEducation, icon: LOAN_ICON.education },
            { value: 'card', label: s.loanCard, icon: LOAN_ICON.card },
          ]}
        />
      </Shell>
    );
  }
  return (
    <Shell
      s={s}
      icon={STEP_ICON.emi}
      title={s.loanDetailsQ}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={draft.emi <= 0n}
      onContinue={() => void save('emi', { emi: draft })}
    >
      <AmountDay
        s={s}
        currency={currency}
        amount={draft.emi}
        day={draft.day}
        onAmount={(emi) => setDraft({ ...draft, emi })}
        onDay={(day) => setDraft({ ...draft, day })}
      >
        <DayStepper
          label={s.monthsLeft}
          value={draft.monthsLeft}
          min={1}
          max={360}
          onChange={(monthsLeft) => setDraft({ ...draft, monthsLeft })}
        />
        <ChipRow
          variant="brand"
          onCard
          value={String(draft.monthsLeft)}
          options={MONTH_CHOICES.map((m) => ({ value: m, label: m }))}
          onChange={(m) => setDraft({ ...draft, monthsLeft: Number(m) })}
        />
      </AmountDay>
    </Shell>
  );
}

function EatStep({ s, currency, locale, save, skip, index, total }: StepProps & Pos) {
  const [freq, setFreq] = useState<EatFreq | null>(null);
  const [pickFreq, setPickFreq] = useState<EatFreq | null>(null);
  const [each, setEach] = useState<bigint | null>(null);
  const [pickEach, setPickEach] = useState<string | null>(null);
  const [monthly, setMonthly] = useState(0n);
  useInnerBack(each !== null ? () => setEach(null) : freq ? () => setFreq(null) : null);
  const presets = eatOutPresets(currency);
  if (!freq) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.eatOut}
        title={s.eatQ}
        index={index}
        total={total}
        onSkip={skip}
        continueDisabled={!pickFreq}
        onContinue={() => setFreq(pickFreq)}
      >
        <OptionGrid<EatFreq>
          value={pickFreq}
          onChange={setPickFreq}
          options={[
            { value: 'rarely', label: s.eatRarely, icon: EAT_ICON.rarely },
            { value: 'week12', label: s.eat12, icon: EAT_ICON.week12 },
            { value: 'week34', label: s.eat34, icon: EAT_ICON.week34 },
            { value: 'daily', label: s.eatMost, icon: EAT_ICON.daily },
          ]}
        />
      </Shell>
    );
  }
  if (each === null) {
    return (
      <Shell
        s={s}
        icon={STEP_ICON.eatOut}
        title={s.eatEachQ}
        index={index}
        total={total}
        onSkip={skip}
        continueDisabled={pickEach === null}
        onContinue={() => {
          if (pickEach === null) return;
          const amount = BigInt(pickEach);
          setEach(amount);
          setMonthly(eatOutMonthly(freq, amount, currency));
        }}
      >
        <OptionGrid<string>
          value={pickEach}
          onChange={setPickEach}
          options={presets.map((p) => ({
            value: String(p),
            label: format(money(p, currency), { locale }),
            icon: EATEN_EACH_ICON,
          }))}
        />
      </Shell>
    );
  }
  return (
    <Shell
      s={s}
      icon={STEP_ICON.eatOut}
      title={fill(s.eatMonthly, { amount: format(money(monthly, currency), { locale }) })}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={monthly <= 0n}
      onContinue={() => void save('eatOut', { eatOut: { freq, each, monthly } })}
    >
      <Stepper s={s} currency={currency} value={monthly} onChange={setMonthly} />
    </Shell>
  );
}

const BANDS: readonly [SavingsBand, PlainKey][] = [
  ['none', 'saveNone'],
  ['under1', 'saveUnder1'],
  ['1to3', 'save1to3'],
  ['3to6', 'save3to6'],
  ['6plus', 'save6plus'],
];

function SavingsStep({ s, save, skip, index, total }: StepProps & Pos) {
  const [band, setBand] = useState<SavingsBand | null>(null);
  return (
    <Shell
      s={s}
      icon={STEP_ICON.savings}
      title={s.savingsQ}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={!band}
      onContinue={() => band && void save('savings', { savings: band }, band)}
    >
      <OptionGrid<SavingsBand>
        value={band}
        onChange={setBand}
        options={BANDS.map(([value, key]) => ({ value, label: s[key], icon: SAVINGS_ICON[value] }))}
      />
    </Shell>
  );
}

function CapStep({ s, currency, free, save, skip, index, total }: StepProps & Pos) {
  const step = budgetStep(free, currency);
  const [cap, setCap] = useState(() => (free / step) * step);
  return (
    <Shell
      s={s}
      icon={STEP_ICON.cap}
      title={s.capQ}
      index={index}
      total={total}
      onSkip={skip}
      continueDisabled={cap <= 0n}
      onContinue={() => void save('cap', { cap })}
    >
      <Text variant="caption" tone="muted">
        {s.capHint}
      </Text>
      <Stepper s={s} currency={currency} value={cap} onChange={setCap} />
    </Shell>
  );
}

interface Pos {
  index: number;
  total: number;
}

const BILL_LABEL: Record<BillId, PlainKey> = {
  electricity: 'billElectricity',
  mobile: 'billMobile',
  wifi: 'billWifi',
  gas: 'billGas',
  household_help: 'billHelp',
  school: 'billSchool',
  building_fees: 'billSociety',
  insurance: 'billInsurance',
  investment_contribution: 'billSip',
};

const STEP_VIEW: Record<SetupStep, ComponentType<StepProps & Pos>> = {
  income: (p) => <IncomeStep {...p} />,
  home: (p) => <HomeStep {...p} />,
  bills: (p) => <BillsStep {...p} />,
  emi: (p) => <EmiStep {...p} />,
  eatOut: (p) => <EatStep {...p} />,
  savings: (p) => <SavingsStep {...p} />,
  cap: (p) => <CapStep {...p} />,
};

function Reveal({
  s,
  currency,
  locale,
  ledger,
  today,
}: {
  s: S;
  currency: CurrencyCode;
  locale: string;
  ledger: ReturnType<typeof usePersonalLedger>;
  today: string;
}) {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const sum = setupSummary(ledger.recurrings, today, currency);
  const perDay = setupDailyPace(ledger, sum.free, currency, today) ?? sum.perDay;
  const f = (v: bigint): string => format(money(v, currency), { locale });
  const month = dateTimeFormat(locale, { month: 'long' }).format(new Date(`${today}T12:00:00`));
  const next = sum.next;
  const nextLine = !next
    ? null
    : next.days === 0
      ? fill(s.nextBillToday, { name: next.name })
      : fill(plural(locale, next.days, s.nextBillIn), { name: next.name, n: next.days });
  const row = (label: string, value: string, sub?: string) => (
    <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="body">{label}</Text>
        {sub ? (
          <Text variant="micro" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <Text variant="body" style={{ fontWeight: '700' }}>
        {value}
      </Text>
    </Row>
  );
  return (
    <Screen>
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.spacing.lg,
          gap: theme.spacing.lg,
          paddingTop: theme.spacing.lg,
        }}
      >
        <Text variant="title" accessibilityRole="header">
          {fill(s.revealTitle, { month })}
        </Text>
        <Card style={{ gap: theme.spacing.md }}>
          {row(s.comingIn, f(sum.comingIn))}
          {row(
            s.fixedBills,
            f(sum.fixedTotal),
            fill(plural(locale, sum.fixedCount, s.fixedBillsCount), { n: sum.fixedCount }),
          )}
          {row(s.freeToSpend, f(sum.free), fill(s.perDay, { amount: f(perDay) }))}
        </Card>
        {nextLine ? (
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
            <Text variant="body" style={{ flex: 1 }}>
              {nextLine}
            </Text>
          </Row>
        ) : null}
        <View style={{ flex: 1 }} />
        <View style={{ paddingBottom: clearance + theme.spacing.lg }}>
          <Button fullWidth label={s.doneBtn} onPress={() => router.back()} />
        </View>
      </View>
    </Screen>
  );
}

function SetupBody() {
  const { t, locale } = useStrings();
  const s = t.personalSetup;
  const ownerId = useViewerId() ?? '';
  const { session } = useAuth();
  const currency = useDefaultCurrency();
  const region = deviceCountry();
  const upsert = useUpsertPersonalRecord();
  const ledger = usePersonalLedger();
  const params = useLocalSearchParams<{ step?: string }>();
  const [today] = useState(() => todayIso());
  useEffect(() => dismissPersonalIntro(ownerId), [ownerId]);
  // A question-by-question flow: no launch prompt may open over it.
  useEffect(() => {
    setOverlayBusy('personal-setup', true);
    return () => setOverlayBusy('personal-setup', false);
  }, []);
  // From a "finish" row the flow starts at that question; otherwise at the top.
  const [order] = useState<readonly SetupStep[]>(() => {
    const at = SETUP_STEPS.findIndex((x) => x === params.step);
    return at > 0 ? SETUP_STEPS.slice(at) : SETUP_STEPS;
  });
  const [index, setIndex] = useState(0);
  const [inner, setInner] = useState<(() => void) | null>(null);
  // A function value would be read as an updater, so wrap it.
  const registerInner = useCallback((fn: (() => void) | null) => setInner(() => fn), []);

  useEffect(() => {
    if (ownerId) void rememberSetup(ownerId, {});
  }, [ownerId]);

  const labels: Record<string, string> = {
    'income:salary': s.incomeSalary,
    'income:business': s.incomeBusiness,
    'income:freelance': s.incomeFreelance,
    'income:pension': s.incomePension,
    'home:rent': s.homeRent,
    'home:home_loan': s.homeEmi,
    'loan:car': `${s.loanCar} ${s.emiLabel}`,
    'loan:personal': `${s.loanPersonal} ${s.emiLabel}`,
    'loan:secured_other': `${s.loanGold} ${s.emiLabel}`,
    'loan:education': `${s.loanEducation} ${s.emiLabel}`,
    'loan:card': `${s.loanCard} ${s.emiLabel}`,
    ...Object.fromEntries(BILL_IDS.map((id) => [`bill:${id}`, s[BILL_LABEL[id]]])),
  };
  const ctx: SetupContext = { ownerId, currency, today, label: (k) => labels[k] ?? k };

  const save: Save = async (step, answers, savings) => {
    if (!session) return;
    for (const record of answersToRecords(answers, ctx)) {
      if (
        record.recordKind === 'recurring' &&
        !setupAmountChanged(
          ledger.recurrings.find((r) => r.id === record.recordId && r.active)?.amount ?? null,
          BigInt(String(record.data.amount ?? 0)),
        )
      )
        continue;
      try {
        await upsert.mutateAsync(record);
      } catch {
        // Local-first: a failed write is retried by the queue, never shown as a refusal.
      }
    }
    await rememberSetup(ownerId, { step, savings });
    setIndex((i) => i + 1);
  };
  const skip = (): void => setIndex((i) => i + 1);

  if (index >= order.length) {
    return <Reveal s={s} currency={currency} locale={locale} ledger={ledger} today={today} />;
  }
  const step = order[index]!;
  const StepView = STEP_VIEW[step];
  const prefill = setupPrefill(ledger.recurrings, ctx);
  const incomePrefill = prefill.income;
  const homePrefill = prefill.home;
  const billPrefill = prefill.bills;
  return (
    <InnerBackContext.Provider value={registerInner}>
      <BackContext.Provider value={inner ?? (index > 0 ? () => setIndex((i) => i - 1) : null)}>
        <View style={{ flex: 1 }} key={step}>
          <StepView
            s={s}
            region={region}
            currency={currency}
            locale={locale}
            save={save}
            skip={skip}
            free={setupSummary(ledger.recurrings, today, currency).free}
            index={index}
            total={order.length}
            incomePrefill={incomePrefill}
            homePrefill={homePrefill}
            billPrefill={billPrefill}
          />
        </View>
      </BackContext.Provider>
    </InnerBackContext.Provider>
  );
}

export default function PersonalSetupScreen() {
  return (
    <PersonalGuard>
      <SetupBody />
    </PersonalGuard>
  );
}
