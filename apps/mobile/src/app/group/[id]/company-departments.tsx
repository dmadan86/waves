/** Business More: departments (owner only). */

import { useLocalSearchParams } from 'expo-router';

import { CompanyDepartments } from '@/components/company/bar/CompanyDepartments';

export default function CompanyDepartmentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CompanyDepartments groupId={id ?? ''} />;
}
