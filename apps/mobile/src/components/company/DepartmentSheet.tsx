import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Sheet, Text, useTheme } from '@waves/ui';

import { EditTextSheet } from '@/components/EditTextSheet';
import { ListRow, SectionHeader } from '@/components/standard';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { useCompanyEntries } from '@/data/companyEntries';
import {
  departmentName,
  useDepartmentEditor,
  useDepartments,
  useSetMemberDepartment,
} from '@/data/companyDepartments';
import { fill, plural, useStrings } from '@/i18n';
import { peopleByDepartment } from '@/lib/departmentPeople';
import { useDialog } from '@/lib/dialog';

/** Department picker for a member, or owner-only department management when manageOnly is set. */
export function DepartmentSheet({
  groupId,
  visible,
  onClose,
  memberId,
  departmentId,
  manageOnly = false,
}: {
  groupId: string;
  visible: boolean;
  onClose: () => void;
  memberId?: string;
  departmentId?: string | null;
  manageOnly?: boolean;
}) {
  const view = useCompanyEntries(groupId);
  const departments = useDepartments(groupId);
  const editor = useDepartmentEditor(groupId);
  const setDepartment = useSetMemberDepartment(groupId);
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const [menuId, setMenuId] = useState<string | null>(null);
  const anchors = useRowAnchors<string>();
  const [editing, setEditing] = useState<{ id?: string; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canManage = view.isOwner;
  const people = peopleByDepartment(view.members);
  const menuDepartment = departments.find((item) => item.id === menuId);
  const menuItems: OverflowMenuItem[] = menuDepartment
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
                body:
                  (people.get(menuDepartment.id)?.length ?? 0) > 0
                    ? fill(
                        plural(
                          locale,
                          people.get(menuDepartment.id)?.length ?? 0,
                          t.company.departmentRemoveBody,
                        ),
                        { name: menuDepartment.name },
                      )
                    : menuDepartment.name,
                confirmLabel: t.company.departmentRemove,
                tone: 'danger',
              })
            )
              editor.remove(menuDepartment.id);
          },
        },
      ]
    : [];
  const selected = departmentName(departments, departmentId) ? (departmentId ?? null) : null;
  // Choosing a department for one person, as opposed to managing the list.
  const picking = !manageOnly && !!memberId;

  return (
    <>
      <Sheet
        style={{ maxHeight: '88%' }}
        visible={visible}
        onClose={onClose}
        closeLabel={t.common.close}
      >
        <ScrollView
          style={{ flexShrink: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing.sm }}
        >
          <SectionHeader title={manageOnly ? t.company.departments : t.company.department} />
          {picking && memberId ? (
            <>
              {[{ id: null, name: t.company.departmentNone }, ...departments].map(
                (department, index) => {
                  const chosen = selected === department.id;
                  return (
                    <ListRow
                      key={department.id ?? 'none'}
                      title={department.name}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: chosen, disabled: setDepartment.isPending }}
                      // The tick, or an empty slot of the same width: no chevron,
                      // because a tap chooses here rather than opening anything.
                      trailing={
                        chosen ? (
                          <Ionicons name="checkmark" size={20} color={theme.color.brand} />
                        ) : (
                          <View style={{ width: 20 }} />
                        )
                      }
                      onPress={
                        setDepartment.isPending
                          ? undefined
                          : () =>
                              setDepartment.mutate(
                                { memberId, departmentId: department.id },
                                { onSuccess: onClose },
                              )
                      }
                      divider={index < departments.length || canManage}
                    />
                  );
                },
              )}
            </>
          ) : null}
          {canManage ? (
            <>
              {/* Rename and delete live on the Departments screen. Picking for a
                  person lists each department once; listing them again here as
                  a second, manage-only set read as duplicates, and a tap on one
                  opened Rename instead of choosing it. */}
              {picking
                ? null
                : departments.map((department) => (
                    <ListRow
                      key={`manage-${department.id}`}
                      title={department.name}
                      trailing={
                        <View ref={anchors.ref(department.id)} collapsable={false}>
                          <Button
                            label="⋮"
                            variant="secondary"
                            accessibilityLabel={t.company.departmentActions}
                            onPress={() =>
                              anchors.open(department.id, () => setMenuId(department.id))
                            }
                          />
                        </View>
                      }
                      onPress={() => setEditing({ id: department.id, value: department.name })}
                      divider
                    />
                  ))}
              <Button
                fullWidth
                label={`+ ${t.company.departmentAdd}`}
                disabled={departments.length >= 30}
                onPress={() => setEditing({ value: '' })}
              />
            </>
          ) : null}
          {!manageOnly && departments.length === 0 && !canManage ? (
            <Text variant="caption" tone="muted">
              {t.company.departmentNone}
            </Text>
          ) : null}
        </ScrollView>
      </Sheet>
      <OverflowMenu
        visible={menuId !== null}
        onClose={() => setMenuId(null)}
        items={menuItems}
        anchor={anchors.anchor}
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
    </>
  );
}
