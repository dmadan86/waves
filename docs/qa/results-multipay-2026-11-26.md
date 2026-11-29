# Multi-payer QA fixes, 2026-11-26 (branch fix/qa-multipay)

1. Review badge 11 to 28: not caused by group saves. The badge is open captures plus local SMS drafts (AppTabBar via useCaptures). The Add expense form only writes a form draft (draftKey), cleared on save, never a capture. Caused by voice drafts (stored on parse, never cleared); fixed elsewhere. No change here.
2. Restored label: restore activity rows have an empty payload, so the headline fell back to the category. recentActivity now fills description/amount for restored rows like deleted.
3. Web activity: describeActivity names restores; new activityAmount shows amounts (group feed uses current expense figures for delete/restore; global feeds use payload amounts for added/edited).
4. Web itemised detail: new itemizedRows lists each line with its claimers (read-only).
5. Edit auto-balance: edit opens with every recorded payer locked, so nobody absorbed a typed change. Typing on an edit now holds only the typed figure. Add unchanged.
6. Split by item multi-payer: skipped. itemize.tsx hardcodes the signed-in member as sole payer with no payer UI; the payers control lives inline in add-expense.tsx and is not reusable, so this is a feature, not a small reuse.
