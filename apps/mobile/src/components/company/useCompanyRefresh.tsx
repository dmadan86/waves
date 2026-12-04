import { RefreshControl } from 'react-native';

import { useTheme } from '@waves/ui';

import { usePullRefresh } from '@/lib/pullRefresh';

/** The pull-to-refresh control for a company screen's ScrollView: a pull always runs a sync pull. */
export function useCompanyRefresh() {
  const theme = useTheme();
  const pull = usePullRefresh();
  return (
    <RefreshControl
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
      tintColor={theme.color.brand}
    />
  );
}
