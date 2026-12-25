/** Strings for web parity batch 4 (groupsTools): recurring editor, group import, category budgets, plan picture. */

export interface GroupsToolsStrings {
  recurring: {
    add: string;
    edit: string;
    newTitle: string;
    editTitle: string;
    description: string;
    amount: string;
    paidBy: string;
    severalPayers: string;
    splitBetween: string;
    splitKind: string;
    equal: string;
    exact: string;
    exactFor: string;
    category: string;
    repeats: string;
    everyN: string;
    everyNLabel: string;
    secondDay: string;
    starts: string;
    ends: string;
    save: string;
    saving: string;
    cancel: string;
    otherSplit: string;
    problems: {
      name: string;
      amount: string;
      people: string;
      payers: string;
      split: string;
      startDate: string;
      endDate: string;
    };
  };
  importFile: {
    title: string;
    sub: string;
    intro: string;
    chooseFile: string;
    template: string;
    columnsTitle: string;
    columnsBody: string;
    columnsNeeded: string;
    next: string;
    back: string;
    peopleTitle: string;
    peopleBody: string;
    noPeople: string;
    choose: string;
    newPerson: string;
    reviewTitle: string;
    reviewSummary: string;
    noDescription: string;
    duplicate: string;
    wontImport: string;
    progress: string;
    importing: string;
    importN: string;
    doneTitle: string;
    doneBody: string;
    openGroup: string;
    entryBody: string;
    entryAction: string;
    pickGroup: string;
    fileProblems: {
      too_large: string;
      too_many_rows: string;
      empty: string;
      encoding: string;
      unreadable: string;
    };
    columns: {
      date: string;
      description: string;
      amount: string;
      currency: string;
      paid_by: string;
      split: string;
      category: string;
      type: string;
      person: string;
      ignore: string;
    };
  };
  categoryBudgets: {
    title: string;
    empty: string;
    clear: string;
    category: string;
    cap: string;
    set: string;
  };
  planShare: {
    action: string;
    failed: string;
  };
}

export const groupsToolsEn: GroupsToolsStrings = {
  recurring: {
    add: 'Add a repeating expense',
    edit: 'Edit',
    newTitle: 'New repeating expense',
    editTitle: 'Edit repeating expense',
    description: 'What is it for',
    amount: 'Amount',
    paidBy: 'Paid by',
    severalPayers: 'Several people (kept as is)',
    splitBetween: 'Split between',
    splitKind: 'How to split',
    equal: 'Equally',
    exact: 'Exact amounts',
    exactFor: 'Share for {name}',
    category: 'Category',
    repeats: 'Repeats',
    everyN: 'Every few months',
    everyNLabel: 'Every how many months',
    secondDay: 'Second day of the month (1 to 28)',
    starts: 'Starts on',
    ends: 'Ends on (optional)',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    otherSplit:
      'This one uses a split the web cannot edit. You can change its name, category and schedule here; use the app for the amount and split.',
    problems: {
      name: 'Give it a name.',
      amount: 'Enter an amount above zero.',
      people: 'Pick at least one person to split between.',
      payers: 'The amount paid has to match the total.',
      split: 'The shares do not add up to the total.',
      startDate: 'Pick a real start date.',
      endDate: 'The end date cannot be before the start.',
    },
  },
  importFile: {
    title: 'Import expenses',
    sub: 'From a file',
    intro:
      'Bring in expenses from a CSV, a spreadsheet or a Splitwise export. You will see every row before anything is saved.',
    chooseFile: 'Choose a file',
    template: 'Download a template',
    columnsTitle: 'Check the columns',
    columnsBody: 'Tell us what each column is. Anything marked Ignore is skipped.',
    columnsNeeded: 'Mark the amount column, or one column per person.',
    next: 'Next',
    back: 'Back',
    peopleTitle: 'Who is who',
    peopleBody:
      'Match each name in the file to someone in this group, or add them as a new person.',
    noPeople: 'That file names nobody to import.',
    choose: 'Choose…',
    newPerson: 'Add as a new person',
    reviewTitle: 'Review the rows',
    reviewSummary: '{count} rows will be imported, {total} in total.',
    noDescription: 'No description',
    duplicate: 'may already be here',
    wontImport: 'will not import',
    progress: 'Imported {done} of {total}…',
    importing: 'Importing…',
    importN: 'Import {count} rows',
    doneTitle: 'Imported',
    doneBody: '{expenses} expenses, {settlements} payments and {ghosts} new people were added.',
    openGroup: 'Open the group',
    entryBody: 'Bring a CSV, spreadsheet or Splitwise export into one of your groups.',
    entryAction: 'Import into this group',
    pickGroup: 'Pick a group first',
    fileProblems: {
      too_large: 'That file is over 5 MB.',
      too_many_rows: 'That file has too many rows (2000 at most).',
      empty: 'That file has nothing in it.',
      encoding: 'That file is not UTF-8. Save it as CSV UTF-8 and try again.',
      unreadable: 'That file could not be read.',
    },
    columns: {
      date: 'Date',
      description: 'Description',
      amount: 'Amount',
      currency: 'Currency',
      paid_by: 'Paid by',
      split: 'Split',
      category: 'Category',
      type: 'Type',
      person: "A person's amount",
      ignore: 'Ignore',
    },
  },
  categoryBudgets: {
    title: 'Category budgets',
    empty: 'No category has a budget yet.',
    clear: 'Remove budget',
    category: 'Category',
    cap: 'Budget',
    set: 'Set budget',
  },
  planShare: {
    action: 'Share as picture',
    failed: 'Could not make the picture.',
  },
};
