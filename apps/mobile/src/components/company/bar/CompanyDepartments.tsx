/** Business departments: the owner's list with who is in each. Add, rename and delete live here. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { IconButton, iconSize, Text, useTheme } from '@waves/ui';

import { EditTextSheet } from '@/components/EditTextSheet';
import { OverflowMenu } from '@/components/OverflowMenu';
import { SectionShell } from '@/components/company/bar/SectionShell';
import { EmptyCard, ListRow, PlainHeader, StandardCard } from '@/components/standard';
import { MAX_DEPARTMENTS, useDepartmentEditor, useDepartments } from '@/data/companyDepartments';
import { useCompanyEntries } from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { peopleByDepartment } from '@/lib/departmentPeople';
import { useDialog } from '@/lib/dialog';
import { useRowAnchors } from '@/lib/useOverflowAnchor';

export function CompanyDepartments({ groupId }: { groupId: string }) {
  const view = useCompanyEntries(groupId);
  const departments = useDepartments(groupId);
  const editor = useDepartmentEditor(groupId);
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const rows = useRowAnchors<string>();
  const [menuId, setMenuId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id?: string; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const people = peopleByDepartment(view.members);
  const full = departments.length >= MAX_DEPARTMENTS;
  const add = () => setEditing({ value: '' });
  const menuDepartment = departments.find((d) => d.id === menuId);
  // Say who is affected: the people in it are left with no department.
  const removeBody = (d: { id: string; name: string }): string => {
    const n = people.get(d.id)?.length ?? 0;
    return n > 0
      ? fill(plural(locale, n, t.company.departmentRemoveBody), { name: d.name })
      : d.name;
  };

  return (
    <SectionShell
      groupId={groupId}
      view={view}
      ownerOnly
      header={
        <PlainHeader
          title={t.company.departments}
          trailing={
            full ? undefined : (
              <IconButton label={t.company.departmentAdd} onPress={add}>
                <Ionicons name="add" size={iconSize.xl} color={theme.color.text} />
              </IconButton>
            )
          }
        />
      }
    >
      {departments.length === 0 ? (
        <EmptyCard
          icon="layers-outline"
          title={t.company.departmentsNone}
          action={{ label: t.company.departmentAdd, onPress: add }}
        />
      ) : (
        <StandardCard>
          {departments.map((d, i) => {
            const list = people.get(d.id) ?? [];
            const open = openId === d.id;
            return (
              <ListRow
                key={d.id}
                title={d.name}
                subtitle={plural(locale, list.length, t.company.employeeCount)}
                accessibilityState={{ expanded: open }}
                onPress={() => setOpenId(open ? null : d.id)}
                divider={i < departments.length - 1}
                trailing={
                  <IconButton
                    label={`${t.company.departmentActions}: ${d.name}`}
                    repeatable
                    buttonRef={rows.ref(d.id)}
                    onPress={() => rows.open(d.id, () => setMenuId(d.id))}
                  >
                    <Ionicons
                      name="ellipsis-vertical"
                      size={iconSize.md}
                      color={theme.color.textMuted}
                    />
                  </IconButton>
                }
                footer={
                  open ? (
                    <View style={{ gap: theme.spacing.xs, paddingTop: theme.spacing.xs }}>
                      {list.length === 0 ? (
                        <Text variant="caption" tone="muted">
                          {t.company.departmentEmpty}
                        </Text>
                      ) : (
                        list.map((m) => (
                          <View key={m.id} style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                            <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>
                              {displayName(m, view.me?.profile_id, null, t.misc.someone)}
                            </Text>
                            <Text variant="caption" tone="muted">
                              {m.role === 'admin'
                                ? t.company.departmentOwner
                                : m.role === 'manager'
                                  ? t.company.manager
                                  : t.company.roleEmployee}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  ) : undefined
                }
              />
            );
          })}
        </StandardCard>
      )}
      <OverflowMenu
        visible={menuId !== null}
        onClose={() => setMenuId(null)}
        anchor={rows.anchor}
        items={
          menuDepartment
            ? [
                {
                  icon: 'create-outline',
                  label: t.company.departmentRename,
                  onPress: () => setEditing({ id: menuDepartment.id, value: menuDepartment.name }),
                },
                {
                  icon: 'trash-outline',
                  label: t.company.departmentRemove,
                  tone: 'danger',
                  onPress: async () => {
                    if (
                      await confirm({
                        title: t.company.departmentRemove,
                        body: removeBody(menuDepartment),
                        confirmLabel: t.company.departmentRemove,
                        tone: 'danger',
                      })
                    )
                      editor.remove(menuDepartment.id);
                  },
                },
              ]
            : []
        }
      />
      <EditTextSheet
        visible={editing !== null}
        title={editing?.id ? t.company.departmentRename : t.company.departmentAdd}
        value={editing?.value ?? ''}
        maxLength={40}
        error={error}
        onClose={() => {
          setEditing(null);
          setError(null);
        }}
        onSave={(name) => {
          const ok = editing?.id ? editor.rename(editing.id, name) : !!editor.add(name);
          if (ok) {
            setEditing(null);
            setError(null);
          } else setError(t.company.departmentNameError);
        }}
      />
    </SectionShell>
  );
}
