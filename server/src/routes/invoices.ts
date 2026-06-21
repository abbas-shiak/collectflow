import { Router, Request, Response } from "express";
import { query } from "../db.js";
import { requireAuth } from "../middleware.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT id, invoice_number, client_name, client_email, amount, currency,
              due_date, status, current_stage, paused, created_at, updated_at
       FROM invoices WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.session.userId]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("List invoices error:", err);
    return res.status(500).json({ error: "Failed to fetch invoices" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  const { client_name, client_email, amount, due_date, currency = "USD" } = req.body;

  if (!client_email || !amount || !due_date) {
    return res.status(400).json({ error: "client_email, amount, and due_date are required" });
  }

  try {
    const countResult = await query("SELECT COUNT(*) FROM invoices WHERE user_id = $1", [req.session.userId]);
    const count = parseInt(countResult.rows[0].count, 10);
    const invoiceNumber = `INV-${String(2100 + count + 1).padStart(4, "0")}`;
    const id = `inv_${req.session.userId}_${Date.now()}`;
    const derivedClientName = client_name || client_email.split("@")[1]?.split(".")[0] || "New Client";

    const result = await query(
      `INSERT INTO invoices (id, user_id, invoice_number, client_name, client_email, amount, currency, due_date, status, paused)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'unpaid', false)
       RETURNING id, invoice_number, client_name, client_email, amount, currency, due_date, status, current_stage, paused`,
      [id, req.session.userId, invoiceNumber, derivedClientName, client_email, amount, currency, due_date]
    );

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("Create invoice error:", err);
    return res.status(500).json({ error: "Failed to create invoice" });
  }
});

router.put("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, paused } = req.body;

  try {
    const check = await query("SELECT id FROM invoices WHERE id = $1 AND user_id = $2", [id, req.session.userId]);
    if (check.rows.length === 0) return res.status(404).json({ error: "Invoice not found" });

    const updates: string[] = [];
    const vals: unknown[] = [];
    let idx = 1;

    if (status !== undefined) { updates.push(`status = $${idx++}`); vals.push(status); }
    if (paused !== undefined) {
      updates.push(`paused = $${idx++}`);
      vals.push(paused);
      if (paused === false && status === undefined) {
        updates.push(`status = CASE WHEN due_date < CURRENT_DATE THEN 'overdue' ELSE 'unpaid' END`);
      }
    }

    if (updates.length === 0) return res.status(400).json({ error: "Nothing to update" });

    vals.push(id, req.session.userId);
    const result = await query(
      `UPDATE invoices SET ${updates.join(", ")} WHERE id = $${idx++} AND user_id = $${idx++}
       RETURNING id, invoice_number, client_name, client_email, amount, currency, due_date, status, current_stage, paused`,
      vals
    );
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("Update invoice error:", err);
    return res.status(500).json({ error: "Failed to update invoice" });
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    await query("DELETE FROM invoices WHERE id = $1 AND user_id = $2", [id, req.session.userId]);
    return res.json({ ok: true });
  } catch (err) {
    console.error("Delete invoice error:", err);
    return res.status(500).json({ error: "Failed to delete invoice" });
  }
});

export default router;
