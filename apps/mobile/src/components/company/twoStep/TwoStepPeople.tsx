import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, IconButton, iconSize, useTheme } from '@waves/ui';

import { OverflowMenu } from '@/components/OverflowMenu';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { MenuAnchor } from '@/components/SortMenu';
import { ListRow, SectionHeader, StandardCard } from '@/components/standard';
import {
  useDecideDevice,
  useResetTwoStep,
  useTwoStepOverview,
  type TwoStepOverview,
} from '@/data/companyTwoStep';
import { fill, useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { useFlagEnabled } from '@/lib/flags';
import { useToast } from '@/lib/toast';
import { useViewerRole } from '@/lib/useCompanyTab';

type Member = TwoStepOverview['members'][number];

/** New-phone approvals and "Reset two-step", for owners and managers of a company that requires it. */
export function TwoStepPeople({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const { confirm } = useDialog();
  const toast = useToast();
  const flag = useFlagEnabled('company_two_step');
  const role = useViewerRole(groupId);
  const viewerIsOwner = role === 'admin';
  const overview = useTwoStepOverview(groupId, flag && (viewerIsOwner || role === 'manager'));
  const decide = useDecideDevice(groupId);
  const reset = useResetTwoStep(groupId);
  const data = overview.data;
  if (!flag || !data?.requireTwoStep) return null;

  const resettable = data.members.filter((m) => m.hasFactor && m.canReset);
  if (data.pendingDevices.length === 0 && resettable.length === 0) return null;

  const fail = () => toast.show(t.twoStep.tryLater, 'negative');
  const answer = async (requestId: string, name: string, approve: boolean) => {
    const ok = await confirm({
      title: fill(approve ? t.twoStep.approveTitle : t.twoStep.declineTitle, { name }),
      body: approve ? t.twoStep.approveBody : t.twoStep.declineBody,
      confirmLabel: approve ? t.twoStep.approve : t.twoStep.decline,
      tone: approve ? undefined : 'danger',
    });
    if (ok) await decide.mutateAsync({ requestId, approve }).catch(fail);
  };
  const resetMember = async (member: Member) => {
    const ok = await confirm({
      title: fill(t.twoStep.resetTitle, { name: member.name }),
      body: t.twoStep.resetBody,
      confirmLabel: t.twoStep.reset,
      tone: 'danger',
    });
    if (ok) await reset.mutateAsync(member.memberId).catch(fail);
  };
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={t.twoStep.peopleTitle} />
      <StandardCard style={{ paddingVertical: theme.spacing.sm }}>
        {data.pendingDevices.map((device) => (
          <View key={device.requestId}>
            <ListRow
              divider={false}
              leading={<PersonAvatar name={device.name} size={28} />}
              title={device.name}
              subtitle={fill(t.twoStep.newPhoneRow, { platform: device.platform ?? '' }).trim()}
            />
            {/* Below the name: two buttons beside it crush the name at 360dp or a large font. */}
            <View
              style={{
                flexDirection: 'row',
                gap: theme.spacing.sm,
                paddingBottom: theme.spacing.sm,
              }}
            >
              <Button
                style={{ flex: 1 }}
                size="sm"
                variant="secondary"
                label={t.twoStep.decline}
                disabled={decide.isPending}
                onPress={() => void answer(device.requestId, device.name, false)}
              />
              <Button
                style={{ flex: 1 }}
                size="sm"
                variant="brand"
                label={t.twoStep.approve}
                disabled={decide.isPending}
                onPress={() => void answer(device.requestId, device.name, true)}
              />
            </View>
          </View>
        ))}
        {resettable.map((member, index) => (
          <MemberRow
            key={member.memberId}
            member={member}
            divider={index < resettable.length - 1}
            onReset={() => void resetMember(member)}
          />
        ))}
      </StandardCard>
    </View>
  );
}

function MemberRow({
  member,
  divider,
  onReset,
}: {
  member: Member;
  divider: boolean;
  onReset: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | 'open' | null>(null);
  return (
    <>
      <ListRow
        divider={divider}
        leading={<PersonAvatar name={member.name} size={28} />}
        title={member.name}
        subtitle={t.twoStep.memberOn}
        trailing={
          <View ref={ref} collapsable={false}>
            <IconButton
              label={fill(t.twoStep.moreFor, { name: member.name })}
              onPress={() =>
                ref.current?.measureInWindow((x, y, width, height) =>
                  setAnchor(width > 0 ? { x, y, width, height } : 'open'),
                )
              }
            >
              <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.textMuted} />
            </IconButton>
          </View>
        }
      />
      <OverflowMenu
        visible={anchor !== null}
        onClose={() => setAnchor(null)}
        anchor={anchor === 'open' ? null : anchor}
        items={[
          { icon: 'refresh-outline', label: t.twoStep.reset, tone: 'danger', onPress: onReset },
        ]}
      />
    </>
  );
}
