import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const reminderSecret = Deno.env.get("REMINDER_CRON_SECRET");
const resendApiKey = Deno.env.get("RESEND_API_KEY");
const senderEmail = Deno.env.get("REMINDER_FROM_EMAIL");

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!reminderSecret || request.headers.get("x-reminder-secret") !== reminderSecret) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !senderEmail) {
    return new Response("Reminder email service is not configured", { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const today = new Date().toISOString().slice(0, 10);
  const { data: expenses, error: expenseError } = await supabase
    .from("recurring_expenses")
    .select("id,user_id,name,amount,due_date,reminder_sent_for")
    .eq("email_reminder", true)
    .lte("due_date", today);

  if (expenseError) {
    console.error("Could not load due recurring expenses", expenseError);
    return new Response("Could not load due recurring expenses", { status: 500 });
  }

  let sent = 0;
  for (const expense of expenses ?? []) {
    if (expense.reminder_sent_for === expense.due_date) continue;

    const { data: userResult, error: userError } = await supabase.auth.admin.getUserById(expense.user_id);
    if (userError) {
      console.error(`Could not load account for recurring expense ${expense.id}`, userError);
      continue;
    }
    const email = userResult.user?.email;
    if (!email) continue;

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("currency")
      .eq("user_id", expense.user_id)
      .maybeSingle();
    if (profileError) {
      console.error(`Could not load currency for recurring expense ${expense.id}`, profileError);
    }
    const currency = profile?.currency ?? "KES";
    const formattedAmount = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).format(Number(expense.amount));
    const dueDate = new Date(`${expense.due_date}T00:00:00Z`).toLocaleDateString("en", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: senderEmail,
        to: [email],
        subject: `Payment due: ${expense.name}`,
        text: `${expense.name} (${formattedAmount}) was due on ${dueDate} and has not been marked as paid. Open Ledgerly to record the payment.`,
      }),
    });

    if (!response.ok) {
      console.error(`Email delivery failed for recurring expense ${expense.id}`, await response.text());
      continue;
    }

    const { error: updateError } = await supabase
      .from("recurring_expenses")
      .update({ reminder_sent_for: expense.due_date })
      .eq("id", expense.id)
      .eq("user_id", expense.user_id)
      .eq("due_date", expense.due_date);

    if (updateError) {
      console.error(`Could not mark reminder sent for recurring expense ${expense.id}`, updateError);
      continue;
    }
    sent += 1;
  }

  return Response.json({ sent });
});
