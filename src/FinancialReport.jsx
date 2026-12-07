import { useMemo } from "react";
import { FileText, Printer, X } from "lucide-react";
import { buildFinancialReport } from "./lib/financialReport.js";

function formatCurrency(value, currency) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
}

function ReportHeader({ report, page }) {
  return (
    <div className="report-running-header">
      <span>Ledgerly · Financial report</span>
      <span>Page {page}</span>
    </div>
  );
}

function ReportPage({ children, className = "" }) {
  return <section className={`report-page ${className}`}>{children}</section>;
}

function ReportTable({ columns, rows, emptyMessage }) {
  if (!rows.length) return <p className="report-empty">{emptyMessage}</p>;
  return (
    <table className="report-table">
      <thead><tr>{columns.map((column) => <th key={column.label} className={column.numeric ? "numeric" : ""}>{column.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, rowIndex) => (
        <tr key={row.key ?? rowIndex}>
          {columns.map((column) => <td key={column.label} className={column.numeric ? "numeric" : ""}>{column.render ? column.render(row) : row[column.key]}</td>)}
        </tr>
      ))}</tbody>
    </table>
  );
}

export default function FinancialReport({ transactions, debts, currency, dateRangeBounds, onClose }) {
  const report = useMemo(() => buildFinancialReport({
    transactions,
    debts,
    currency,
    dateRangeBounds,
  }), [transactions, debts, currency, dateRangeBounds]);
  const incomeShare = report.totalIncome
    ? Math.round((report.incomeBySource[0]?.amount ?? 0) / report.totalIncome * 100)
    : 0;
  const spendingTotal = report.spendingByCategory.reduce((total, category) => total + category.amount, 0);
  const largestCategory = report.spendingByCategory[0];
  const cashFlowMax = Math.max(1, ...report.monthly.flatMap((month) => [month.income, month.spending, month.investments]));
  const bottomLine = report.netAfterInvesting >= 0
    ? `The ledger shows ${formatCurrency(report.netAfterInvesting, currency)} net cash flow after spending and investments. Review tagged credit draws and returned loan principal before assigning the full surplus to savings.`
    : `The ledger shows a ${formatCurrency(Math.abs(report.netAfterInvesting), currency)} cash-flow gap. Use recorded income as the spending limit until the trend improves.`;

  const listedIncomeSources = report.incomeBySource.slice(0, 7);
  const otherIncomeSources = report.incomeBySource.slice(7);
  const incomeRows = [
    ...listedIncomeSources,
    ...(otherIncomeSources.length ? [{
      name: "Other sources",
      amount: otherIncomeSources.reduce((total, source) => total + source.amount, 0),
      count: otherIncomeSources.reduce((total, source) => total + source.count, 0),
    }] : []),
  ].map((source) => ({
    ...source,
    share: report.totalIncome ? source.amount / report.totalIncome : 0,
    comment: source.amount / (report.totalIncome || 1) >= 0.5
      ? "Largest income stream; monitor continuity"
      : "Recorded income source",
  }));
  const spendingRows = report.spendingByCategory.slice(0, 8).map((category) => ({
    ...category,
    share: spendingTotal ? category.amount / spendingTotal : 0,
  }));
  const paymentMethodRows = report.paymentMethods.slice(0, 8);

  return (
    <div className="modal-backdrop financial-report-backdrop">
      <section className="financial-report-dialog" role="dialog" aria-modal="true" aria-labelledby="financial-report-title">
        <div className="financial-report-toolbar">
          <div><strong>Financial report preview</strong><span>Generated from your ledger and the selected date range.</span></div>
          <div>
            <button type="button" className="secondary-button" onClick={() => window.print()}><Printer size={15} /> Print / Save PDF</button>
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close report"><X size={18} /></button>
          </div>
        </div>
        <div className="financial-report-document" id="financial-report-print">
          <ReportPage className="report-cover">
            <ReportHeader report={report} page={1} />
            <div className="report-cover-heading">
              <span className="report-kicker">LEDGERLY · PERSONAL FINANCE</span>
              <h1 id="financial-report-title">{report.title}</h1>
              <small>{formatNumber(report.transactionCount)} ledger entries · All amounts in {currency}</small>
            </div>
            <div className="report-kpis">
              {[
                ["Income (excl. tagged credit)", report.totalIncome],
                ["Money out (incl. loan principal)", report.moneyOut],
                [report.creditLabel, report.creditDrawn],
                ["Average monthly income", report.averageMonthlyIncome],
              ].map(([label, amount]) => (
                <article className="report-kpi" key={label}>
                  <strong>{formatCurrency(amount, currency)}</strong>
                  <span>{label}</span>
                </article>
              ))}
            </div>
            <h2 className="report-section-heading">Key findings</h2>
            <ul className="report-findings">
              {report.findings.map((finding) => <li key={finding}>{finding}</li>)}
            </ul>
            <div className="report-bottom-line">
              <strong>Bottom line</strong>
              <p>{bottomLine}</p>
            </div>
          </ReportPage>

          <ReportPage>
            <ReportHeader report={report} page={2} />
            <h2 className="report-page-title">1. Cash flow</h2>
            <p className="report-lead">Cash inflows, spending, and investment contributions across the statement period.</p>
            <div className="report-chart-legend">
              <span><i className="report-legend income" />Cash inflows</span>
              <span><i className="report-legend spending" />Money out</span>
              <span><i className="report-legend investing" />Investments</span>
            </div>
            {report.monthly.length ? (
              <div className="report-cashflow-chart">
                {report.monthly.map((month) => (
                  <div className="report-chart-column" key={month.key}>
                    <div className="report-chart-bars">
                      <i className="income" style={{ height: `${Math.max(2, month.income / cashFlowMax * 100)}%` }} />
                      <i className="spending" style={{ height: `${Math.max(2, month.spending / cashFlowMax * 100)}%` }} />
                      <i className="investing" style={{ height: `${Math.max(2, month.investments / cashFlowMax * 100)}%` }} />
                    </div>
                    <span>{month.label}</span>
                  </div>
                ))}
              </div>
            ) : <p className="report-empty">There are no dated transactions in this timeline.</p>}
            <ReportTable
              columns={[
                { label: "Month", key: "label" },
                { label: "Cash inflows", numeric: true, render: (row) => formatCurrency(row.income, currency) },
                { label: "Money out", numeric: true, render: (row) => formatCurrency(row.spending, currency) },
                { label: "Investments", numeric: true, render: (row) => formatCurrency(row.investments, currency) },
                { label: "Net", numeric: true, render: (row) => formatCurrency(row.net, currency) },
              ]}
              rows={report.monthly}
              emptyMessage="No monthly cash-flow data is available."
            />
            <p className="report-note">Money out includes recorded expenses, transaction costs, and principal repaid on borrowed loans. Investment contributions are shown separately.</p>
          </ReportPage>

          <ReportPage className="report-spending-page">
            <ReportHeader report={report} page={3} />
            <h2 className="report-page-title">2. Where the money went</h2>
            <p className="report-lead">Largest recorded spending categories and payees.</p>
            <div className="report-stat-strip">
              <div><strong>{formatCurrency(largestCategory?.amount ?? 0, currency)}</strong><span>{largestCategory?.name ?? "No spending"} · largest category</span></div>
              <div><strong>{formatCurrency(report.p2pAmount, currency)}</strong><span>{formatNumber(report.p2pCount)} person-to-person sends</span></div>
              <div><strong>{formatNumber(report.uniquePayees)}</strong><span>distinct expense payees</span></div>
            </div>
            <h3 className="report-subheading">Spending by category</h3>
            <ReportTable
              columns={[
                { label: "Category", key: "name" },
                { label: "Total", numeric: true, render: (row) => formatCurrency(row.amount, currency) },
                { label: "Share", numeric: true, render: (row) => `${Math.round(row.share * 100)}%` },
              ]}
              rows={spendingRows}
              emptyMessage="No expenses were recorded in this timeline."
            />
            <h3 className="report-subheading">Largest payees</h3>
            <ReportTable
              columns={[
                { label: "Recipient / merchant", key: "name" },
                { label: "Payments", numeric: true, render: (row) => formatNumber(row.count) },
                { label: "Total", numeric: true, render: (row) => formatCurrency(row.amount, currency) },
              ]}
              rows={report.topPayees.slice(0, 5)}
              emptyMessage="No payees are available for this timeline."
            />
            <h3 className="report-subheading">Person-to-person transfers</h3>
            <ReportTable
              columns={[
                { label: "Person", key: "name" },
                { label: "Transfers", numeric: true, render: (row) => formatNumber(row.count) },
                { label: "Total sent", numeric: true, render: (row) => formatCurrency(row.amount, currency) },
              ]}
              rows={report.topP2PSends}
              emptyMessage="No person-to-person transfers were recorded in this timeline."
            />
            <p className="report-note">Payees are based on transaction names and person-to-person beneficiary labels. Confirm unfamiliar or recurring destinations before changing your plan.</p>
          </ReportPage>

          <ReportPage>
            <ReportHeader report={report} page={4} />
            <h2 className="report-page-title">3. Income quality</h2>
            <p className="report-lead">Where recorded income came from, and how concentrated those sources are.</p>
            <div className="report-stat-strip">
              <div><strong>{formatCurrency(report.totalIncome, currency)}</strong><span>Recorded income, excluding tagged credit</span></div>
              <div><strong>{incomeShare}%</strong><span>Share from largest source</span></div>
              <div><strong>{formatCurrency(report.totalCashInflows, currency)}</strong><span>Cash inflows, including tagged credit and loan principal</span></div>
            </div>
            <ReportTable
              columns={[
                { label: "Source / category", key: "name" },
                { label: "Entries", numeric: true, render: (row) => formatNumber(row.count) },
                { label: `Total (${currency})`, numeric: true, render: (row) => formatCurrency(row.amount, currency) },
                { label: "Share", numeric: true, render: (row) => `${Math.round(row.share * 100)}%` },
                { label: "Comment", key: "comment" },
              ]}
              rows={incomeRows}
              emptyMessage="No income sources were recorded in this timeline."
            />
            <div className="report-callout">
              <strong>Income resilience</strong>
              <p>{incomeShare >= 0.5 && report.incomeBySource.length > 1
                ? `${report.incomeBySource[0].name} accounts for ${incomeShare}% of income. Review how you would manage if this stream changed.`
                : "Keep source labels consistent so changes in income can be identified over time."}</p>
            </div>
          </ReportPage>

          <ReportPage>
            <ReportHeader report={report} page={5} />
            <h2 className="report-page-title">4. Credit and Fees</h2>
            <p className="report-lead">Credit and fee figures include only activity recorded or explicitly tagged in the ledger.</p>
            <div className="report-kpis report-kpis-two">
              {[
                ["Tagged credit drawn", report.creditDrawn],
                ["Tagged credit repayments", report.creditRepayments],
                ["Fees and transaction costs", report.totalFees],
                ["Borrowed principal repaid", report.borrowedPrincipalRepaid],
                ["Outstanding borrowed principal", report.outstandingBorrowed],
                ["Investment contributions", report.investmentTotal],
              ].map(([label, amount]) => (
                <article className="report-kpi" key={label}>
                  <strong>{formatCurrency(amount, currency)}</strong>
                  <span>{label}</span>
                </article>
              ))}
            </div>
            <div className="report-callout">
              <strong>Interpretation</strong>
              <p>{report.hasCreditTags
                ? "Credit totals include transactions with names or notes tagged as Fuliza, overdraft, M-Shwari, mobile loan, or payday loan. Tagged draws are excluded from recorded income and shown separately. Confirm that tagged entries are complete."
                : "No transactions were explicitly tagged as Fuliza, overdraft, M-Shwari, mobile loan, or payday loan. Untagged borrowing may not be reflected here."}</p>
            </div>
            <p className="report-note">Fees combine transaction-cost fields and expenses categorized as “Fees & charges”. Loan principal repayments are included in cash outflow; loan interest is counted from its expense transaction.</p>
          </ReportPage>

          <ReportPage>
            <ReportHeader report={report} page={6} />
            <h2 className="report-page-title">5. Payment patterns</h2>
            <p className="report-lead">Frequency, size, and payment methods for the selected timeline.</p>
            <div className="report-stat-strip">
              <div><strong>{formatNumber(report.expenseCount)}</strong><span>non-fee expense entries</span></div>
              <div><strong>{formatCurrency(report.averageExpense, currency)}</strong><span>average expense entry</span></div>
              <div><strong>{formatNumber(report.smallPayments)}</strong><span>expense entries of {currency} 100 or less ({Math.round(report.smallPaymentShare * 100)}%)</span></div>
            </div>
            <h3 className="report-subheading">Payment methods</h3>
            <ReportTable
              columns={[
                { label: "Method", key: "name" },
                { label: "Entries", numeric: true, render: (row) => formatNumber(row.count) },
                { label: "Transaction total", numeric: true, render: (row) => formatCurrency(row.amount, currency) },
              ]}
              rows={paymentMethodRows}
              emptyMessage="Payment methods were not recorded."
            />
            <h2 className="report-page-title report-recommendation-title">6. Recommendations</h2>
            <ol className="report-recommendations">
              {report.recommendations.map((recommendation) => <li key={recommendation}>{recommendation}</li>)}
            </ol>
          </ReportPage>

          <ReportPage>
            <ReportHeader report={report} page={7} />
            <h2 className="report-page-title">7. Report notes</h2>
            <p className="report-lead">Scope and calculation notes for the figures in this report.</p>
            <div className="report-callout">
              <strong>How to read the cash-flow figures</strong>
              <p>Recorded income excludes transactions tagged as short-term credit. Cash inflows include tagged credit draws and repayments of money lent. Money out includes transaction costs, fees, and principal repaid on borrowed loans. Investment contributions are shown separately.</p>
            </div>
            <div className="report-callout report-limitations">
              <strong>Limitations and notes</strong>
              <p>This report summarizes the entries saved in Ledgerly for the selected date range. It cannot include bank or mobile-money activity that was not recorded. Credit labels are inferred from transaction text; names, categories, and payment methods should be verified. Amounts use the selected display currency and are not converted from other currencies. This is general educational information, not personalized financial advice.</p>
            </div>
            <div className="report-closing">
              <FileText size={17} />
              <span>Prepared from {formatNumber(report.transactionCount)} ledger entries for {report.periodLabel}.</span>
            </div>
          </ReportPage>
        </div>
      </section>
    </div>
  );
}
