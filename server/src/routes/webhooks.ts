import { Router, Request, Response } from "express";
import Stripe from "stripe";
import { query } from "../db.js";

const router = Router();

router.post("/stripe", async (req: Request, res: Response) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.warn("Stripe webhook called but STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET not set");
    return res.status(200).json({ received: true });
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = req.headers["stripe-signature"];

  if (!sig) return res.status(400).json({ error: "Missing stripe-signature header" });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Webhook signature verification failed:", message);
    return res.status(400).json({ error: `Webhook Error: ${message}` });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.CheckoutSession;
    const invoiceId = session.metadata?.invoice_id;
    const invoiceNumber = session.metadata?.invoice_number;

    if (invoiceId) {
      try {
        await query(
          `UPDATE invoices SET status = 'paid', paused = false, stripe_payment_intent_id = $1
           WHERE id = $2 AND status != 'paid'`,
          [session.payment_intent, invoiceId]
        );
        console.log(`Invoice ${invoiceNumber || invoiceId} marked as paid via Stripe webhook`);
      } catch (err) {
        console.error("Failed to update invoice after payment:", err);
        return res.status(500).json({ error: "Database update failed" });
      }
    }
  }

  if (event.type === "invoice.paid") {
    const stripeInvoice = event.data.object as Stripe.Invoice;
    const invoiceNumber = stripeInvoice.number;

    if (invoiceNumber) {
      try {
        await query(
          `UPDATE invoices SET status = 'paid', paused = false
           WHERE invoice_number = $1 AND status != 'paid'`,
          [invoiceNumber]
        );
        console.log(`Invoice ${invoiceNumber} marked as paid via invoice.paid event`);
      } catch (err) {
        console.error("Failed to update invoice on invoice.paid:", err);
      }
    }
  }

  return res.json({ received: true });
});

export default router;
