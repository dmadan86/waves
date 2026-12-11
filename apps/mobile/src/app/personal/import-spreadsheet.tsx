/**
 * Import from another app or a spreadsheet: any money app's CSV or Excel export
 * (Wallet, Spendee, Monefy, YNAB…), Waves' own export, or a sheet somebody kept.
 * The Money Manager import's screen in its `any` mode: same preview, category
 * step, progress and Undo, plus a sheet choice and a column step.
 */

import { PersonalGuard } from '@/components/PersonalGuard';

import { MoneyManagerImportBody } from './import-money-manager';

export default function SpreadsheetImportScreen() {
  return (
    <PersonalGuard>
      <MoneyManagerImportBody mode="any" />
    </PersonalGuard>
  );
}
