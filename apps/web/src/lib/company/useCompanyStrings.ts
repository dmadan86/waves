/** One hook per company page-strings module, read from the language the page is in. */
import { useStrings } from '@/i18n-context';

export const useTeamStrings = () => useStrings().t.company.teamPage;
export const useAttendanceStrings = () => useStrings().t.company.attendance;
export const useCalendarStrings = () => useStrings().t.company.calendar;
export const useEmployeeStrings = () => useStrings().t.company.employee;
export const useEntryStrings = () => useStrings().t.company.entry;
export const useWagesStrings = () => useStrings().t.company.wages;
export const useWorkStrings = () => useStrings().t.company.work;
