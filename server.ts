import express from "express";
import { createServer as createViteServer } from "vite";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import dotenv from "dotenv";
import cors from "cors";
import crypto from "crypto";
import * as admin from "firebase-admin";

dotenv.config();

// Firebase Admin Setup
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log("Firebase Admin initialized");
  }
} catch (error) {
  console.error("Error initializing Firebase Admin:", error);
}

const app = express();
const PORT = 3000;

// Supabase Setup (server-side service role stays strictly in process.env)
const DEFAULT_SUPABASE_URL = "https://stkoctnsbmgxrvpfmozo.supabase.co";
function normalizeServerSupabaseUrl(raw?: string): string {
  if (!raw) return DEFAULT_SUPABASE_URL;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.hostname.endsWith(".supabase.co")) {
      return parsed.origin;
    }
    return DEFAULT_SUPABASE_URL;
  } catch {
    return DEFAULT_SUPABASE_URL;
  }
}
const supabaseUrl = normalizeServerSupabaseUrl(process.env.SUPABASE_URL);
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

let supabase: any;
try {
  if (supabaseUrl && supabaseServiceKey) {
    supabase = createClient(supabaseUrl, supabaseServiceKey);
    console.log("Supabase admin client initialized");
  }
} catch (error) {
  console.error("Error initializing Supabase client:", error);
}

// Stripe Setup
let stripe: Stripe | null = null;
try {
  if (process.env.STRIPE_SECRET_KEY) {
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    console.log("Stripe initialized");
  }
} catch (error) {
  console.error("Error initializing Stripe:", error);
}

// Server-side Admin Passcode & Session Signing
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
let claimedAdminHash: { salt: string; hash: string } | null = null;

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, usedSalt, 64).toString("hex");
  return { salt: usedSalt, hash: derived };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: "admin",
      exp: Date.now() + 1000 * 60 * 60 * 12 // 12h
    })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return false;
    const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
    if (!safeEqual(sig, expectedSig)) return false;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return decoded.role === "admin" && typeof decoded.exp === "number" && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

app.use(cors({ origin: true, credentials: true }));

// Webhook endpoint must be before express.json()
app.post("/api/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe) return res.status(500).json({ error: "Stripe not initialized" });
  
  const sig = req.headers["stripe-signature"] as string;
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET || ""
    );
  } catch (err: any) {
    console.error(`Webhook Error: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const metadata = session.metadata;

    if (metadata && supabase) {
      const { appointmentId, userId, serviceId, date, time, clientName, phone, amount } = metadata;
      const numericAmount = parseFloat(amount || "0");

      const { error } = await supabase.from("appointments").insert({
        id: appointmentId,
        user_id: userId,
        service_id: serviceId,
        service: serviceId,
        date,
        time,
        status: "CONFIRMADO",
        amount: numericAmount,
        amount_paid: numericAmount,
        payment_method: "Tarjeta",
        payment_status: "PAGADO",
        payment_reference: session.payment_intent as string,
        client_name: clientName,
        phone: phone
      });

      if (!error) {
        await supabase.from("payments").insert({
          id: `PAY-${appointmentId}`,
          appointment_id: appointmentId,
          client_name: clientName,
          client_phone: phone,
          service_id: serviceId,
          service_title: serviceId,
          payment_method: "Tarjeta",
          payment_status: "PAGADO",
          total_amount: numericAmount,
          paid_amount: numericAmount,
          currency: "PYG",
          reference_number: session.payment_intent as string,
          bank_name: "Stripe",
          paid_at: new Date().toISOString()
        });

        if (process.env.FIREBASE_SERVICE_ACCOUNT) {
          try {
            await admin.messaging().send({
              notification: {
                title: "¡Nueva Cita Pagada! 💅",
                body: `${clientName} ha reservado ${serviceId} para el ${date} a las ${time}h.`
              },
              topic: "admin_notifications"
            });
          } catch (pushErr) {
            console.error("Error sending push notification:", pushErr);
          }
        }
      }
    }
  }

  res.json({ received: true });
});

app.use(express.json({ limit: "10mb" }));

// Admin Auth Routes (passcode stays exclusively on the server)
app.get("/api/admin/status", (_req, res) => {
  const usingEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const configured = usingEnv || claimedAdminHash !== null;
  res.json({ configured, usingEnv });
});

app.post("/api/admin/claim", (req, res) => {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return res.status(409).json({ error: "La clave de administrador ya está configurada en el servidor." });
  }
  if (claimedAdminHash !== null) {
    return res.status(409).json({ error: "La clave de administrador ya fue registrada." });
  }
  const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
  if (password.length < 4) {
    return res.status(400).json({ error: "La clave debe tener al menos 4 caracteres." });
  }
  claimedAdminHash = hashPassword(password);
  const token = signAdminToken();
  return res.json({ token });
});

app.post("/api/admin/login", (req, res) => {
  const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
  if (!password) {
    return res.status(400).json({ error: "Ingresa tu clave de acceso." });
  }

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    if (!safeEqual(password, envPass)) {
      return res.status(401).json({ error: "Clave de administrador incorrecta." });
    }
    return res.json({ token: signAdminToken() });
  }

  if (!claimedAdminHash) {
    return res.status(412).json({ error: "Primero configura una clave de administrador." });
  }

  const candidate = hashPassword(password, claimedAdminHash.salt);
  if (!safeEqual(candidate.hash, claimedAdminHash.hash)) {
    return res.status(401).json({ error: "Clave de administrador incorrecta." });
  }

  return res.json({ token: signAdminToken() });
});

app.post("/api/admin/verify", (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token || !verifyAdminToken(token)) {
    return res.status(401).json({ valid: false });
  }
  return res.json({ valid: true });
});

// Stripe Checkout Route
app.post("/api/create-checkout-session", async (req, res) => {
  if (!stripe) return res.status(500).json({ error: "Stripe not initialized" });
  
  const { appointmentId, userId, serviceId, serviceName, price, date, time, clientName, phone } = req.body;

  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "pyg",
            product_data: {
              name: serviceName,
              description: `Cita para ${date} a las ${time}`,
            },
            unit_amount: price,
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${process.env.APP_URL}/?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.APP_URL}/?status=cancel`,
      metadata: {
        appointmentId,
        userId,
        serviceId,
        date,
        time,
        clientName,
        phone,
        amount: price.toString()
      },
    });

    res.json({ id: session.id, url: session.url });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
    app.get("*", (req, res) => {
      res.sendFile("dist/index.html", { root: "." });
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
