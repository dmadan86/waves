# First run by region, Dec 2026

Traced from code for a brand-new user: launch, sign-in or guest, first Home, first group and expense, first Personal setup. Regions: US, UK, UAE, Australia, India.

| Region | Issue | Status |
| --- | --- | --- |
| US, UK, UAE, AU | First Home sample trip was always in rupees (INR, India country, Asia/Kolkata, UPI rail, Upi settlement). Now it uses the phone's currency (USD, GBP, EUR, AUD, AED; amounts scaled to round figures), country and time zone, a card instead of UPI, a bank settlement, and a foreign-currency expense with a matching rate. Other currencies keep rupees. | Fixed (`demo/fixtures.ts`, test) |
| US, UK, UAE, AU | Phone examples were Indian (`98765 43210`) or Emirati: the add-phone field, the Find person example (`+91 98765 43210`) and "like +91" in the merge error. Now `{code} {local}` fills from the phone's region (new `phoneLocalExample`, `withDialCode`). | Fixed |
| US, UK, UAE, AU | Your own member row said "UPI ID for this group" with a `you@bank` placeholder. Now "Payment details for this group" outside UPI regions (en, ta, hi, ar). | Fixed |
| US, UK, UAE, AU | Personal setup loan step title "EMI, day and months left" (EMI is Indian usage). Now "Payment, ..." in en; ta and hi reworded. Arabic already neutral. | Fixed |
| All | Currency, number format, date format, phone country, rails and festivals already follow the device region (PRs #2168, #2171). Re-checked: no hardcoded INR, `en-IN`, `+91` or Kolkata left in the first-run path. | OK |
| All | Week start is Monday everywhere (owner decision 2026-11-28). The company attendance calendar still uses the regional start. | Deferred (owner decision) |
| Arabic | Language and RTL follow the device. Picking Arabic in app on an LTR phone shows the existing restart prompt. Phone fields stay as typed. | OK (no change) |
| IN | Behaviour unchanged: rupee sample, UPI, `+91 98765 43210`, EMI wording via region hints. | OK |
| US, UK, UAE, AU | Company module (GST/GSTIN/PAN/IFSC fields, "Daily allowance", holiday placeholder "Diwali") is India-first. DetailsForm and the GST section are already gated. | Deferred (owner decision) |
| US, UK | Mileage is kilometres only; miles need a stored unit, which needs a migration. | Deferred (migration, note only) |
| All | Example text "800 lunch with Anu", "add 500 to Goa trip", demo item names "Goa" are Indian-flavoured. Harmless, no region logic. | Deferred (copy) |
