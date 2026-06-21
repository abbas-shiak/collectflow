import { Router, Request, Response } from "express";
import { query } from "../db.js";
import { requireAuth } from "../middleware.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req: Request, res: Response) => {
  try {
    const result = await query(
      "SELECT * FROM sequence_settings WHERE user_id = $1",
      [req.session.userId]
    );
    if (result.rows.length === 0) {
      return res.json({ stage_1_days: 3, stage_2_days: 0, stage_3_days: 3, stage_4_days: 7 });
    }
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("Get sequences error:", err);
    return res.status(500).json({ error: "Failed to fetch sequence settings" });
  }
});

router.put("/", async (req: Request, res: Response) => {
  const { stage_1_days, stage_2_days, stage_3_days, stage_4_days, sender_name, sender_email } = req.body;
  try {
    const result = await query(
      `INSERT INTO sequence_settings (user_id, stage_1_days, stage_2_days, stage_3_days, stage_4_days, sender_name, sender_email)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO UPDATE SET
         stage_1_days = EXCLUDED.stage_1_days,
         stage_2_days = EXCLUDED.stage_2_days,
         stage_3_days = EXCLUDED.stage_3_days,
         stage_4_days = EXCLUDED.stage_4_days,
         sender_name = EXCLUDED.sender_name,
         sender_email = EXCLUDED.sender_email
       RETURNING *`,
      [req.session.userId, stage_1_days ?? 3, stage_2_days ?? 0, stage_3_days ?? 3, stage_4_days ?? 7, sender_name ?? "CollectFlow", sender_email ?? "billing@collectflow.app"]
    );
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("Update sequences error:", err);
    return res.status(500).json({ error: "Failed to update sequence settings" });
  }
});

export default router;
