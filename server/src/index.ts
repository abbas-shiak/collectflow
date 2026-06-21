import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import cors from "cors";
import { pool } from "./db.js";
import authRouter from "./routes/auth.js";
import invoicesRouter from "./routes/invoices.js";
import portalRouter from "./routes/portal.js";
import sequencesRouter from "./routes/sequences.js";
import webhooksRouter from "./routes/webhooks.js";
import { startCronWorker } from "./workers/cron.js";

const app = express();
const PORT = parseInt(process.env.API_PORT || "3001", 10);

const PgSession = connectPgSimple(session);

app.set("trust proxy", 1);

app.use(cors({ origin: true, credentials: true }));

app.use(
  session({
    store: new PgSession({ pool, tableName: "session", createTableIfMissing: false }),
    secret: process.env.SESSION_SECRET || "collectflow-dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: "lax",
    },
  })
);

// Stripe webhook needs raw body — register BEFORE express.json()
app.post(
  "/api/webhooks/stripe",
  express.raw({ type: "application/json" }),
  webhooksRouter
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRouter);
app.use("/api/invoices", invoicesRouter);
app.use("/api/portal", portalRouter);
app.use("/api/sequences", sequencesRouter);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

startCronWorker();

app.listen(PORT, "0.0.0.0", () => {
  console.log(`CollectFlow API server listening on port ${PORT}`);
  console.log(`Health: http://localhost:${PORT}/api/health\n`);
});
