import { Router, Request, Response } from "express";
import Stripe from "stripe";
import { query } from "../db.js";

const router = Router();

router.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const result = await query(
      `SELECT i.id, i.invoice_number, i.client_name, i.client_email, i.amount, i.currency,
              i.due_date, i.status, i.paused, u.company_name
       FROM invoices i JOIN users u ON i.user_id = u.id
       WHERE i.id = $1`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Invoice not found" });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("Portal fetch error:", err);
    return res.status(500).json({ error: "Failed to fetch invoice" });
  }
});

router.post("/:id/checkout", async (req: Request, res: Response) => {
  const { id } = req.params;

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(503).json({ error: "Stripe is not configured. Add STRIPE_SECRET_KEY to enable payments." });
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

  try {
    const result = await query(
      "SELECT id, invoice_number, client_name, client_email, amount, currency, status FROM invoices WHERE id = $1",
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Invoice not found" });
    const invoice = result.rows[0];

    if (invoice.status === "paid") {
      return res.status(400).json({ error: "Invoice is already paid" });
    }

    const origin = req.headers.origin || `https://${req.headers.host}`;

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      customer_email: invoice.client_email,
      metadata: { invoice_id: id, invoice_number: invoice.invoice_number },
      line_items: [
        {
          price_data: {
            currency: (invoice.currency || "USD").toLowerCase(),
            product_data: {
              name: `Invoice ${invoice.invoice_number}`,
              description: `Payment from ${invoice.client_name}`,
            },
            unit_amount: Math.round(Number(invoice.amount) * 100),
          },
          quantity: 1,
        },
      ],
      success_url: `${origin}/portal/${id}?paid=1`,
      cancel_url: `${origin}/portal/${id}`,
    });

    return res.json({ url: session.url });
  } catch (err) {
    console.error("Checkout error:", err);
    return res.status(500).json({ error: "Failed to create checkout session" });
  }
});

export default router;
