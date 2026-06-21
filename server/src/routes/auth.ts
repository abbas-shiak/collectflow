import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { query } from "../db.js";

const router = Router();

declare module "express-session" {
  interface SessionData {
    userId: number;
    userEmail: string;
    companyName: string;
  }
}

router.post("/register", async (req: Request, res: Response) => {
  const { company_name, business_email, password } = req.body;

  if (!company_name || !business_email || !password) {
    return res.status(400).json({ error: "All fields are required" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }

  try {
    const existing = await query("SELECT id FROM users WHERE business_email = $1", [business_email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "Email already registered" });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const result = await query(
      "INSERT INTO users (company_name, business_email, password_hash) VALUES ($1, $2, $3) RETURNING id, company_name, business_email",
      [company_name, business_email, password_hash]
    );
    const user = result.rows[0];

    await query(
      "INSERT INTO sequence_settings (user_id, sender_name, sender_email) VALUES ($1, $2, $3)",
      [user.id, company_name, business_email]
    );

    const today = new Date();
    const fmt = (d: Date) => d.toISOString().split("T")[0];
    const seedInvoices = [
      { id: `inv_${user.id}_001`, number: "INV-2041", client: "Northwind Logistics", email: "ap@northwind.co", amount: 12450.00, days: 11 },
      { id: `inv_${user.id}_002`, number: "INV-2042", client: "Helio Analytics", email: "billing@helio.io", amount: 4820.50, days: -9 },
      { id: `inv_${user.id}_003`, number: "INV-2043", client: "Atlas Manufacturing", email: "finance@atlasmfg.com", amount: 28900.00, days: -22 },
      { id: `inv_${user.id}_004`, number: "INV-2044", client: "Beacon Health Corp", email: "accounts@beaconhc.com", amount: 7600.00, days: 4 },
      { id: `inv_${user.id}_005`, number: "INV-2045", client: "Quartz Studio", email: "hello@quartz.studio", amount: 1980.00, days: 24 },
      { id: `inv_${user.id}_006`, number: "INV-2046", client: "Vertex Robotics", email: "ap@vertexrobotics.com", amount: 54300.00, days: -3 },
    ];
    for (const inv of seedInvoices) {
      const dueDate = new Date(today);
      dueDate.setDate(dueDate.getDate() + inv.days);
      const status = inv.number === "INV-2044" ? "paid" : inv.days < 0 ? "overdue" : "unpaid";
      const paused = inv.number === "INV-2043" || inv.number === "INV-2046";
      await query(
        `INSERT INTO invoices (id, user_id, invoice_number, client_name, client_email, amount, due_date, status, paused)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [inv.id, user.id, inv.number, inv.client, inv.email, inv.amount, fmt(dueDate), status, paused]
      );
    }

    req.session.userId = user.id;
    req.session.userEmail = user.business_email;
    req.session.companyName = user.company_name;

    return res.status(201).json({ id: user.id, company_name: user.company_name, business_email: user.business_email });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ error: "Registration failed" });
  }
});

router.post("/login", async (req: Request, res: Response) => {
  const { business_email, password } = req.body;

  if (!business_email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  try {
    const result = await query(
      "SELECT id, company_name, business_email, password_hash FROM users WHERE business_email = $1",
      [business_email]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    req.session.userId = user.id;
    req.session.userEmail = user.business_email;
    req.session.companyName = user.company_name;

    return res.json({ id: user.id, company_name: user.company_name, business_email: user.business_email });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Login failed" });
  }
});

router.post("/logout", (req: Request, res: Response) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Logout failed" });
    res.clearCookie("connect.sid");
    return res.json({ ok: true });
  });
});

router.get("/me", (req: Request, res: Response) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  return res.json({
    id: req.session.userId,
    business_email: req.session.userEmail,
    company_name: req.session.companyName,
  });
});

export default router;
