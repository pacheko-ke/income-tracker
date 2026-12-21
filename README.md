# Ledgerly - Personal Finance

Ledgerly - Personal Finance is a React/Vite finance tracker. User data is stored in Supabase Postgres and protected by Supabase Auth and row-level security. The Vite app can be deployed to Vercel.

Financial amounts are displayed in Kenyan shillings (KES).

The Overview, Transactions, and Analytics date filters include 30-day, 90-day, year-to-date, all-time, and custom From–To ranges. The default is the past 30 calendar days. Dates in the ledger display as `DD/MM/YY`.

After your ledger has loaded online once, Ledgerly keeps a per-account copy in this browser and lets you view and update it offline. Offline changes are queued on this device and sync automatically when the connection returns while Ledgerly is open, or the next time you open it. The first sign-in and initial ledger download require internet access.

Transaction details remain editable, but amounts and transaction costs can only be changed during the first 24 hours after creation. This limit is enforced in the app and by the database; run the latest `supabase/schema.sql` to apply the database rule.

On the Overview sheet, choose **Generate report** to preview a seven-section financial analysis for the selected date range, including spending categories, largest payees, and the top five person-to-person recipients. Use **Print / Save PDF** in the preview to save or print the report. It summarizes recorded ledger transactions and debt repayments; credit activity is identified from transaction text, so unrecorded or untagged activity may be missing.

## Set up Supabase

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql).
   Re-run the latest version of this file after app updates that add or update database tables or functions; it is written to apply safely to an existing Ledgerly schema. The offline payment queue relies on the current retry-safe payment functions in this file.
3. In Supabase Auth URL settings, allow your local URL (`http://localhost:5173`) and your deployed Vercel URL as redirect URLs.
4. To enable Google sign-in, enable the Google provider under Supabase Auth providers. Create a Google OAuth web client and add the callback URL shown by Supabase (usually `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI in Google Cloud. Enter the Google client ID and secret in Supabase—not in this frontend or Vercel.
5. Copy the project URL and anon/publishable key from Supabase project API settings.
6. Add the project URL and public anon/publishable key locally. You can use the `VITE_` names below or the `SUPABASE_URL` and `SUPABASE_ANON_KEY`/`SUPABASE_PUBLISHABLE_KEY` names:

   ```text
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
   ```

7. Run `npm run dev`, then create an account in Ledgerly. If email confirmation is enabled, confirm the email before signing in.

If Ledgerly reports that `public.transactions` is missing from the schema cache, run the full `supabase/schema.sql` file in the SQL Editor for the same project URL configured in the app. If you have just created the tables and the error persists, run `NOTIFY pgrst, 'reload schema';` in the SQL Editor, then retry in Ledgerly.

Do not put a Supabase `service_role` key in this frontend or in any `VITE_` variable. The browser uses only the public anon/publishable key; row-level security ensures each account can access only its own records.

## Importing payslips

On the **Transactions** sheet, choose **Import payslip** and select a text-based PDF. Ledgerly extracts the pay period, gross pay, net pay, and itemized deductions in your browser; the PDF is not uploaded. Entries are assigned to the month after the payslip period, when the salary is used (for example, a November payslip is dated to December). Gross pay is suggested as salary income. Deductions are suggested as expenses or investments based on their labels, and possible duplicate entries start unchecked. Review and edit the suggested names, types, categories, amounts, and dates before importing.

Loan and salary-advance deductions can be matched to an existing borrowed loan. Ledgerly records them against that month's scheduled installment instead of as a regular expense, applying scheduled interest first and the remainder to principal. A matching installment and repayment schedule are required; otherwise, import the deduction as an expense.

Scanned/image-only PDFs are not supported because they need OCR. The importer supports PDFs up to 10 MB and 10 pages, and requires gross pay, total deductions, net pay, and a month/year in the payslip.

## Debts and lending

The **Debts** sheet tracks money borrowed and money lent, including principal, annual interest rate, term in months, final maturity date, and payment history. Borrowed loans can include a one-time processing fee, recorded as an expense on the loan date and kept outside principal. Choose flat-rate or reducing-balance interest to generate a monthly installment schedule backwards from the maturity date. Record an actual payment against a schedule installment; principal updates the outstanding balance, while interest is automatically recorded as an expense for borrowed debt or income for money lent. The schedule is a projection; actual interest is entered when recording each payment rather than accrued automatically.

Loans can be classified as Sacco, personal debt, or bank loans. Payment methods and references can be saved with transactions. Beneficiaries can be explicitly saved to your account for reuse in person-to-person transfers, including before recording the first transfer; previous recipients are also suggested. Investment entries can be recorded as standalone savings by choosing an appropriate category such as Retirement and leaving the goal set to **No goal**; goal linking is optional (for example, for NSSF contributions). For a goal with recurring contributions, recording more than one contribution at once splits it into separate transactions on the configured schedule, distributing any transaction cost proportionally. The **Regular savings** section on the Goals & investments sheet shows each moved goal as its own card and combines unassigned contributions into a **General savings** card; it does not list individual transactions. Moving a goal removes its target and recurring reminder while keeping and grouping its linked contributions. Goals are ordered by progress, can be archived (including incomplete goals), and cannot be deleted. Financial values can be hidden from the workbook header.

The **Recurring** sheet stores regular bills and subscriptions. Recording a payment larger than the scheduled amount splits it into separate expense transactions on consecutive scheduled dates, distributes its transaction cost proportionally, and advances the next due date for each covered period. Enable email reminders on an expense to receive a message when it remains unpaid on its due date. Email delivery needs a deployed Supabase Edge Function and a Resend account:

1. Re-run the latest `supabase/schema.sql` in the Supabase SQL Editor.
2. Deploy `supabase/functions/recurring-expense-reminders/index.ts` with JWT verification disabled (the function validates its own secret header): `supabase functions deploy recurring-expense-reminders --no-verify-jwt`.
3. Configure the function secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` (a verified Resend sender), and a strong `REMINDER_CRON_SECRET`. Never put these secrets in the frontend or source control.
4. In Supabase Cron, schedule a daily `POST` to `https://<project-ref>.supabase.co/functions/v1/recurring-expense-reminders` and include the header `x-reminder-secret: <REMINDER_CRON_SECRET>`. Store the project URL and reminder secret in Supabase Vault if the Cron job calls the function with `pg_net`. The function skips bills already reminded for their current due date; recording payment advances the date and enables the next reminder.

## Weekly and monthly emailed reports

Users can enable emailed financial summaries from the mail button in the workbook header. Weekly reports are sent every Monday for the previous seven calendar days; monthly reports are sent on the 1st for the previous month.

1. Re-run the latest `supabase/schema.sql` in the Supabase SQL Editor.
2. Deploy `supabase/functions/scheduled-financial-reports/index.ts` with JWT verification disabled: `supabase functions deploy scheduled-financial-reports --no-verify-jwt`.
3. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `REPORT_FROM_EMAIL` (or `REMINDER_FROM_EMAIL`), and a strong `REPORT_CRON_SECRET`.
4. Schedule a daily `POST` to `https://<project-ref>.supabase.co/functions/v1/scheduled-financial-reports` with the header `x-report-secret: <REPORT_CRON_SECRET>`. Supabase Cron runs the schedule even when no user has Ledgerly open.

## Deploy to Vercel

Import the repository into Vercel and use the Vite defaults (`npm run build`, output directory `dist`). Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the Vercel project's environment variables for each deployment environment, then redeploy.

Existing browser data is intentionally not imported. Each new account starts with an empty ledger. Currency and financial records are stored in Supabase; theme and Wrapped dismissal remain device-local preferences.
