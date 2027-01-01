/** Four services to a row: the mark, its name under it, a tick on the ones already added. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { choiceLabel, type Choice, type Labels } from '@/lib/recurringPayments/marks';

import { ServiceLogo } from './ServiceLogo';

export function ServiceGrid<T extends Choice>({
  services,
  labels,
  added,
  onPick,
}: {
  services: readonly T[];
  labels: Labels;
  /** Ids already added here. */
  added: ReadonlySet<string>;
  onPick: (service: T) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const r = t.recurringPay;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: theme.spacing.lg }}>
      {services.map((service) => {
        const name = choiceLabel(service, labels);
        const has = added.has(service.id);
        return (
          <Pressable
            key={service.id}
            testID={`service-${service.id}`}
            accessibilityRole="button"
            accessibilityLabel={has ? `${name}, ${r.added}` : name}
            onPress={() => onPick(service)}
            style={({ pressed }) => ({
              width: '25%',
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingHorizontal: 2,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View>
              <ServiceLogo mark={service.mark} size={60} />
              {has ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -6,
                    end: -6,
                    borderRadius: iconSize.lg,
                    backgroundColor: theme.color.bg,
                  }}
                >
                  <Ionicons name="checkmark-circle" size={iconSize.lg} color={theme.color.brand} />
                </View>
              ) : null}
            </View>
            <Text variant="caption" align="center" numberOfLines={2}>
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
