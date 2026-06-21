import cron from "node-cron";
import { Resend } from "resend";
import { pool } from "../db.js";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const EMAIL_FROM = process.env.EMAIL_FROM || "CollectFlow <noreply@collectflow.app>";

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || `{{${key}}}`);
}

const STAGE_TEMPLATES = [
  {
    stage: 1,
    subject: "Friendly reminder: Invoice {{invoice_number}} due soon",
    body: `Hi {{client_name}},

Just a quick heads-up that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.

You can pay securely here: {{payment_link}}

Thanks for working with us!
— {{sender_name}}`,
  },
  {
    stage: 2,
    subject: "Invoice {{invoice_number}} is due today",
    body: `Hi {{client_name}},

This is a quick note that invoice {{invoice_number}} for {{amount}} is due today.

If you've already sent payment, please disregard. Otherwise, you can settle it here:
{{payment_link}}

Best,
{{sender_name}}`,
  },
  {
    stage: 3,
    subject: "Action needed: Invoice {{invoice_number}} is now overdue",
    body: `Hi {{client_name}},

Our records show invoice {{invoice_number}} for {{amount}}, originally due {{due_date}}, is now 3 days past due.

Please arrange payment at your earliest convenience:
{{payment_link}}

If there's an issue, reply to this email and we'll resolve it right away.

— {{sender_name}}`,
  },
  {
    stage: 4,
    subject: "Urgent: Final notice on invoice {{invoice_number}}",
    body: `Hi {{client_name}},

Invoice {{invoice_number}} for {{amount}} is now 7 days overdue. To avoid late fees and account suspension, please remit payment within 48 hours.

Pay now: {{payment_link}}

If you've already paid, please send proof of payment to {{sender_email}}.

Regards,
{{sender_name}}`,
  },
];

async function sendReminderEmail(
  to: string,
  subject: string,
  body: string
): Promise<boolean> {
  // In test mode, override the recipient so Resend accepts the send
  const effectiveTo = process.env.EMAIL_TO_OVERRIDE || to;

  if (!resend) {
    console.log(`[EMAIL MOCK] To: ${effectiveTo}\nSubject: ${subject}\n\n${body}\n---`);
    return true;
  }
  try {
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: effectiveTo,
      subject: effectiveTo !== to ? `[TEST — orig to: ${to}] ${subject}` : subject,
      text: body,
      html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${body.replace(/</g, "&lt;")}</pre>`,
    });
    if (error) {
      console.error("Resend error:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Email send error:", err);
    return false;
  }
}

async function runEmailEngine() {
  console.log("[CRON] Running email engine at", new Date().toISOString());

  const client = await pool.connect();
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const result = await client.query(`
      SELECT
        i.id, i.invoice_number, i.client_name, i.client_email,
        i.amount, i.currency, i.due_date, i.status, i.current_stage,
        ss.stage_1_days, ss.stage_2_days, ss.stage_3_days, ss.stage_4_days,
        ss.sender_name, ss.sender_email,
        u.id as user_id
      FROM invoices i
      JOIN users u ON i.user_id = u.id
      LEFT JOIN sequence_settings ss ON ss.user_id = u.id
      WHERE i.status IN ('unpaid', 'overdue')
        AND i.paused = false
    `);

    const appUrl = process.env.APP_URL || "https://collectflow.app";

    for (const inv of result.rows) {
      const dueDate = new Date(inv.due_date);
      dueDate.setHours(0, 0, 0, 0);
      const diffDays = Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));

      const s1 = -(inv.stage_1_days ?? 3);
      const s3 = inv.stage_3_days ?? 3;
      const s4 = inv.stage_4_days ?? 7;

      let targetStage: number | null = null;

      if (diffDays === s1 && inv.current_stage < 1) targetStage = 1;
      else if (diffDays === 0 && inv.current_stage < 2) targetStage = 2;
      else if (diffDays === s3 && inv.current_stage < 3) targetStage = 3;
      else if (diffDays >= s4 && inv.current_stage < 4) targetStage = 4;

      if (targetStage === null) continue;

      const template = STAGE_TEMPLATES[targetStage - 1];
      const fmtAmount = new Intl.NumberFormat("en-US", { style: "currency", currency: inv.currency || "USD" }).format(Number(inv.amount));
      const fmtDate = dueDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
      const paymentLink = `${appUrl}/portal/${inv.id}`;

      const vars = {
        invoice_number: inv.invoice_number,
        client_name: inv.client_name,
        amount: fmtAmount,
        due_date: fmtDate,
        payment_link: paymentLink,
        sender_name: inv.sender_name || "CollectFlow",
        sender_email: inv.sender_email || "billing@collectflow.app",
      };

      const subject = fillTemplate(template.subject, vars);
      const body = fillTemplate(template.body, vars);

      console.log(`[CRON] Sending stage ${targetStage} reminder to ${inv.client_email} for ${inv.invoice_number}`);
      const sent = await sendReminderEmail(inv.client_email, subject, body);

      if (sent) {
        const newStatus = diffDays > 0 ? "overdue" : "unpaid";
        await client.query(
          `UPDATE invoices SET current_stage = $1, status = $2 WHERE id = $3`,
          [targetStage, newStatus, inv.id]
        );
      }
    }

    console.log(`[CRON] Email engine complete. Processed ${result.rows.length} active invoices.`);
  } catch (err) {
    console.error("[CRON] Email engine error:", err);
  } finally {
    client.release();
  }
}

export function startCronWorker() {
  runEmailEngine().catch(console.error);

  cron.schedule("0 0 * * *", () => {
    runEmailEngine().catch(console.error);
  });

  console.log("[CRON] Email worker scheduled (daily at midnight UTC)");
}
