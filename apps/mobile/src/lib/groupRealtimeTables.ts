/**
 * Tables whose changes make an open group pull, and the column that scopes each to the group.
 * Each must be in the supabase_realtime publication and have that column (a test checks both).
 */
export const GROUP_REALTIME_FILTERS = {
  expenses: 'group_id',
  settlements: 'group_id',
  group_members: 'group_id',
  activity_log: 'group_id',
  expense_comments: 'group_id',
  // Company: an assigned task or complaint reaches the assignee's open screen without waiting for the poll.
  company_work_tasks: 'group_id',
  company_tickets: 'group_id',
  company_attendance: 'group_id',
} as const;

export const GROUP_REALTIME_TABLES = Object.keys(
  GROUP_REALTIME_FILTERS,
) as (keyof typeof GROUP_REALTIME_FILTERS)[];
