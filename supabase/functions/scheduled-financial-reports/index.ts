import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const reportSecret = Deno.env.get("REPORT_CRON_SECRET");
const resendApiKey = Deno.env.get("RESEND_API_KEY");
const senderEmail = Deno.env.get("REPORT_FROM_EMAIL") ?? Deno.env.get("REMINDER_FROM_EMAIL");

function dateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!reportSecret || request.headers.get("x-report-secret") !== reportSecret) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !senderEmail) {
    return new Response("Scheduled report email service is not configured", { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const today = new Date();
  const day = today.getUTCDay();
  const dateOfMonth = today.getUTCDate();

  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("user_id,currency,report_frequency,report_last_sent_at")
    .eq("report_email_enabled", true);

  if (profileError) {
    console.error("Could not load report preferences", profileError);
    return new Response("Could not load report preferences", { status: 500 });
  }

  let sent = 0;
  for (const profile of profiles ?? []) {
    const frequency = profile.report_frequency;
    if (frequency === "weekly" && day !== 1) continue;
    if (frequency === "monthly" && dateOfMonth !== 1) continue;

    let start: Date;
    let end: Date;
    if (frequency === "weekly") {
      start = addDays(today, -7);
      end = addDays(today, -1);
    } else {
      start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
    }

    const startDate = dateInput(start);
    const endDate = dateInput(end);
    if (profile.report_last_sent_at) {
      const lastSentDate = profile.report_last_sent_at.slice(0, 10);
      if (lastSentDate >= startDate) continue;
    }

    const { data: userResult, error: userError } =
      await supabase.auth.admin.getUserById(profile.user_id);
    if (userError) {
      console.error(`Could not load account ${profile.user_id}`, userError);
      continue;
    }
    const email = userResult.user?.email;
    if (!email) continue;

    const { data: transactions, error: transactionError } = await supabase
      .from("transactions")
      .select("type,category,amount,cost")
      .eq("user_id", profile.user_id)
      .gte("transaction_date", startDate)
      .lte("transaction_date", endDate);
    if (transactionError) {
      console.error(`Could not load transactions for ${profile.user_id}`, transactionError);
      continue;
    }

    let income = 0;
    let expenses = 0;
    let investments = 0;
    const categoryTotals = new Map<string, number>();
    for (const transaction of transactions ?? []) {
      const amount = Number(transaction.amount);
      const cost = Number(transaction.cost ?? 0);
      if (transaction.type === "Income") income += amount;
      if (transaction.type === "Expense") {
        expenses += amount + cost;
        const category = transaction.category || "Unspecified";
        categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + amount + cost);
      }
      if (transaction.type === "Investment") investments += amount;
    }
    const topCategories = [...categoryTotals.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5);

    const currency = profile.currency ?? "KES";
    const periodName = frequency === "weekly" ? "Weekly" : "Monthly";
    const lines = [
      `${periodName} financial report`,
      `${startDate} – ${endDate}`,
      "",
      `Income: ${formatMoney(income, currency)}`,
      `Expenses: ${formatMoney(expenses, currency)}`,
      `Investments: ${formatMoney(investments, currency)}`,
      `Net: ${formatMoney(income - expenses - investments, currency)}`,
    ];
    if (topCategories.length) {
      lines.push("", "Top spending categories:");
      topCategories.forEach(([category, amount]) => {
        lines.push(`- ${category}: ${formatMoney(amount, currency)}`);
      });
    } else {
      lines.push("", "No expense entries were recorded in this period.");
    }
    lines.push("", "Open Ledgerly to review your complete financial report.");

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: senderEmail,
        to: [email],
        subject: `Ledgerly ${periodName.toLowerCase()} financial report`,
        text: lines.join("\n"),
      }),
    });
    if (!response.ok) {
      console.error(`Report delivery failed for ${profile.user_id}`, await response.text());
      continue;
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ report_last_sent_at: new Date().toISOString() })
      .eq("user_id", profile.user_id);
    if (updateError) {
      console.error(`Could not mark report sent for ${profile.user_id}`, updateError);
      continue;
    }
    sent += 1;
  }

  return Response.json({ sent });
});
