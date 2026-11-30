/**
 * Who pays whom, between you and one person.
 *
 * Opened from "Settle up" on their screen, and drawn from the very same
 * `pairBalances` result (through `usePairPerson`), so the total here is the total
 * there: every group's amount added together, never a figure of this screen's
 * own. A group with Simplify on shows the payment its plan asks for and says so
 * ("after simplifying"); every other group shows the direct balance. Each group
 * contributes one or the other, never a blend of the two.
 *
 * A settlement is recorded against one group's ledger, so each row under
 * "Settle up" opens that group's own settle screen. With only one group owing
 * there is nothing to choose, so this screen steps aside to it at once.
 */
import { useEffect, useRef } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  directionalIcon,
  Card,
  iconSize,
  MoneyText,
  Row,
  Screen,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';
import type { CurrencyCode } from '@waves/core';

import { ListCard } from '@/components/standard';
import { withScenic } from '@/components/ScenicScope';
import { PeopleSkeleton } from '@/components/Skeletons';
import {
  HERO_TEXT_SHADOW,
  HeroCircleButton,
  PairGroupCard,
  PairHero,
  PairSheet,
} from '@/components/person/pairParts';
import { directionGroups, type CurrencyTotal } from '@/lib/friendsTotals';
import { fill, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { usePairPerson, type PairGroupRow } from '@/lib/usePairPerson';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useViewerIdentity } from '@/lib/viewerIdentity';
import { settleHref } from '@/lib/groupTab';

function PairSettleScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t } = useStrings();
  const { key, name } = useLocalSearchParams<{ key: string; name?: string }>();
  const person = usePairPerson(key ?? '', name);
  const me = useViewerIdentity();
  const { groups, totals, title, photo, masked } = person;
  const directions = directionGroups(totals);
  const lead = directions[0];
  const owingGroups = groups.filter((group) => group.lines.length > 0);

  // Which way the money runs, for the arrow under the title: from the payer
  // to the payee, whoever the headline says that is.
  const theyPay = lead ? lead.owed : true;

  const settleIn = (group: PairGroupRow): void => router.push(settleHref(group.groupId));
  const only = owingGroups.length === 1 ? owingGroups[0] : undefined;
  // One group owes: nothing to pick, so go straight to its settle screen.
  // Decided once on load: settling one of several later must not bounce the user.
  const decided = useRef(false);
  useEffect(() => {
    if (person.loading || decided.current) return;
    decided.current = true;
    if (only) router.replace(settleHref(only.groupId));
  }, [person.loading, only]);

  return (
    <Screen edges={[]}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: clearance }}
        showsVerticalScrollIndicator={false}
      >
        <PairHero>
          <Row style={{ alignItems: 'center' }}>
            <HeroCircleButton
              icon="chevron-back"
              label={t.common.back}
              onPress={() => router.back()}
            />
          </Row>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Text
              variant="title"
              accessibilityRole="header"
              style={{ color: '#FFFFFF', ...HERO_TEXT_SHADOW }}
            >
              {t.whoPaysWhom}
            </Text>
            <Text
              variant="body"
              numberOfLines={1}
              style={{ color: '#FFFFFF', ...HERO_TEXT_SHADOW }}
            >
              {fill(t.person.pairSubtitle, { name: title })}
            </Text>
          </View>
          <Row
            style={{ alignItems: 'flex-start', justifyContent: 'center', gap: theme.spacing.lg }}
          >
            <PairAvatar label={t.person.you}>
              <PersonAvatar
                name={t.person.you}
                size={52}
                avatarUrl={me.avatarUrl}
                mark={(color) => <Ionicons name="person" size={iconSize.xl} color={color} />}
              />
            </PairAvatar>
            <View style={{ height: 52, justifyContent: 'center' }}>
              <Ionicons
                name={directionalIcon(theyPay ? 'arrow-back' : 'arrow-forward')}
                size={iconSize.xxl}
                color="#FFFFFF"
                accessibilityElementsHidden
              />
            </View>
            <PairAvatar label={title}>
              <PersonAvatar
                name={masked ? t.misc.someone : title}
                size={52}
                avatarUrl={photo}
                ghost={masked || person.unregistered}
              />
            </PairAvatar>
          </Row>
        </PairHero>

        <PairSheet>
          {person.loading ? (
            <PeopleSkeleton />
          ) : (
            <>
              {directions.length === 0 ? (
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <Ionicons
                    name="checkmark-circle"
                    size={iconSize.xl}
                    color={theme.color.positive}
                  />
                  <Text style={{ flex: 1 }}>
                    {owingGroups.length > 0 ? t.person.squareOverall : t.allSettled}
                  </Text>
                </Card>
              ) : (
                <>
                  {directions.map((direction) => (
                    <SettleCard
                      key={direction.owed ? 'owed' : 'owing'}
                      name={title}
                      owed={direction.owed}
                      total={direction.head}
                      rest={direction.rest}
                      avatar={
                        <PersonAvatar
                          name={masked ? t.misc.someone : title}
                          size={44}
                          avatarUrl={photo}
                          ghost={masked || person.unregistered}
                        />
                      }
                    />
                  ))}
                </>
              )}

              {owingGroups.length > 0 ? (
                <>
                  <Text variant="heading" accessibilityRole="header">
                    {t.settleUp}
                  </Text>
                  <ListCard>
                    {owingGroups.map((group, index) => (
                      <PairGroupCard
                        key={group.groupId}
                        group={group}
                        divider={index > 0}
                        onPress={() => settleIn(group)}
                      />
                    ))}
                  </ListCard>
                </>
              ) : null}
            </>
          )}
        </PairSheet>
      </ScrollView>
    </Screen>
  );
}

/** An avatar with its name under it, on the scene. */
function PairAvatar({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: 2, maxWidth: 120 }}>
      {children}
      <Text variant="caption" numberOfLines={1} style={{ color: '#FFFFFF', ...HERO_TEXT_SHADOW }}>
        {label}
      </Text>
    </View>
  );
}

/** The payment to make: who pays whom, the amount, and the way in. */
function SettleCard({
  name,
  owed,
  total,
  rest,
  avatar,
}: {
  name: string;
  owed: boolean;
  total: CurrencyTotal;
  rest: readonly CurrencyTotal[];
  avatar: React.ReactNode;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const sentence = owed ? fill(t.namePaysYou, { name }) : fill(t.youPayName, { name });
  return (
    <View
      accessible
      accessibilityLabel={sentence}
      style={{
        backgroundColor: theme.color.brandSoft,
        borderRadius: theme.radius.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.color.border,
        padding: theme.spacing.md,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        {avatar}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="subheading" numberOfLines={2}>
            {sentence}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', maxWidth: '40%' }}>
          <MoneyText
            exact
            amount={total.net}
            currency={total.currency as CurrencyCode}
            locale={locale}
            variant="heading"
            mode="balance"
            numberOfLines={1}
          />
          {rest.map((line) => (
            <MoneyText
              exact
              key={line.currency}
              amount={line.net}
              currency={line.currency as CurrencyCode}
              locale={locale}
              variant="caption"
              mode="balance"
              numberOfLines={1}
            />
          ))}
        </View>
      </Row>
    </View>
  );
}

export default withScenic(PairSettleScreen);
