import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const env = process.env;
for (const k of ["JWT_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD"]) {
  if (!env[k]) { console.error("Variable manquante : " + k); process.exit(1); }
}
if (env.JWT_SECRET.length < 32) { console.error("JWT_SECRET trop court (32 caractères minimum)."); process.exit(1); }
const MODEL = env.GEMINI_MODEL || env.ANTHROPIC_MODEL || "gemini-2.5-flash";
const ADMIN_EMAIL = env.ADMIN_EMAIL.trim().toLowerCase();

/* ---- Stockage fichier JSON (une seule instance). Pour la montée en charge, passez à PostgreSQL. ---- */
const dir = env.DATA_DIR || "./data";
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, "db.json");
let db = { users: [], wa: [], counter: 0 };
try { db = { ...db, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
const persist = () => { const t = file + ".tmp"; fs.writeFileSync(t, JSON.stringify(db)); fs.renameSync(t, file); };

/* ---- Compte administrateur principal : créé et mis à jour côté serveur à partir des variables d’environnement ---- */
{
  let a = db.users.find(u => u.role === "admin");
  if (!a) { a = { id: crypto.randomUUID(), eduId: "EDU-ADMIN-0001", role: "admin" }; db.users.push(a); }
  a.email = ADMIN_EMAIL;
  if (!a.hash || !bcrypt.compareSync(env.ADMIN_PASSWORD, a.hash)) a.hash = bcrypt.hashSync(env.ADMIN_PASSWORD, 12);
  persist();
}

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
const origins = (env.CORS_ORIGINS || "https://localhost,capacitor://localhost").split(",").map(s => s.trim());
app.use(cors({ origin: (o, cb) => cb(null, !o || origins.includes(o)) }));
app.use(express.json({ limit: "20mb" }));

const pub = u => ({ email: u.email, eduId: u.eduId, role: u.role });
const authLimiter = rateLimit({ windowMs: 15 * 60e3, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Trop de tentatives. Réessayez plus tard." } });
const chatLimiter = rateLimit({ windowMs: 60e3, limit: 20, keyGenerator: r => r.user?.id || r.ip, message: { error: "Trop de demandes." } });

/* Le rôle est TOUJOURS relu dans la base : jamais depuis le jeton ni depuis le client. */
function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || "").replace(/^Bearer /, "");
    const { sub } = jwt.verify(t, env.JWT_SECRET);
    const u = db.users.find(x => x.id === sub);
    if (!u) throw 0;
    req.user = u; next();
  } catch { res.status(401).json({ error: "Connexion requise." }); }
}
const adminOnly = (req, res, next) => req.user.role === "admin" ? next() : res.status(403).json({ error: "Réservé à l’administrateur principal." });
const sign = u => jwt.sign({ sub: u.id }, env.JWT_SECRET, { expiresIn: "30d" });

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.post("/api/auth/register", authLimiter, (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase(), password = String(req.body?.password || "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return res.status(400).json({ error: "Adresse électronique invalide." });
  if (password.length < 10 || password.length > 200) return res.status(400).json({ error: "Mot de passe : 10 caractères minimum." });
  if (email === ADMIN_EMAIL || db.users.some(u => u.email === email)) return res.status(409).json({ error: "Ce compte existe déjà. Connectez-vous." });
  const u = { id: crypto.randomUUID(), email, eduId: "EDU-" + String(++db.counter).padStart(6, "0"), role: "user", hash: bcrypt.hashSync(password, 12) };
  db.users.push(u); persist();
  res.json({ token: sign(u), user: pub(u) });
});

app.post("/api/auth/login", authLimiter, (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase(), password = String(req.body?.password || "");
  const u = db.users.find(x => x.email === email);
  if (!u || !bcrypt.compareSync(password, u.hash)) return res.status(401).json({ error: "Identifiants incorrects." });
  res.json({ token: sign(u), user: pub(u) });
});

app.get("/api/me", auth, (req, res) => res.json({ user: pub(req.user) }));

/* ---- Groupes WhatsApp ---- */
const WA = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,}$/;
const sorted = a => [...a].sort((x, y) => (x.order || 0) - (y.order || 0));
app.get("/api/wa", auth, (_, res) => res.json({ items: sorted(db.wa.filter(g => g.active)).map(({ id, name, desc, url, order }) => ({ id, name, desc, url, order })) }));
app.get("/api/admin/wa", auth, adminOnly, (_, res) => res.json({ items: sorted(db.wa) }));
app.put("/api/admin/wa/:id", auth, adminOnly, (req, res) => {
  const id = req.params.id, b = req.body || {};
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return res.status(400).json({ error: "Identifiant invalide." });
  const name = String(b.name || "").trim().slice(0, 60), desc = String(b.desc || "").trim().slice(0, 160), url = String(b.url || "").trim();
  if (!name) return res.status(400).json({ error: "Nom requis." });
  if (!WA.test(url)) return res.status(400).json({ error: "Lien d’invitation WhatsApp invalide." });
  const g = { id, name, desc, url, active: !!b.active, order: Number.isFinite(+b.order) ? +b.order : 0 };
  const i = db.wa.findIndex(x => x.id === id);
  i < 0 ? db.wa.push(g) : (db.wa[i] = g);
  persist(); res.json({ item: g });
});
app.delete("/api/admin/wa/:id", auth, adminOnly, (req, res) => {
  db.wa = db.wa.filter(g => g.id !== req.params.id); persist(); res.json({ ok: true });
});

/* ---- Assistant IA : la clé Gemini est stockée dans ANTHROPIC_API_KEY côté serveur ---- */
app.post("/api/chat", auth, chatLimiter, async (req, res) => {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "Moteur IA non configuré." });

  const msgs = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const images = Array.isArray(req.body?.images) ? req.body.images.slice(0, 4) : [];
  if (!msgs.length || msgs.length > 40 || msgs.at(-1)?.role !== "user") {
    return res.status(400).json({ error: "Requête invalide." });
  }

  const OK = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  const validImages = images.filter(
    i => OK.includes(i.media_type) && typeof i.data === "string" && i.data.length < 7e6
  );

  const contents = msgs.map((m, idx) => {
    const role = m.role === "assistant" ? "model" : "user";
    const text = String(m.content || "").slice(0, 30000);
    const parts = [];

    if (idx === msgs.length - 1 && role === "user" && validImages.length) {
      for (const img of validImages) {
        parts.push({
          inlineData: {
            mimeType: img.media_type,
            data: img.data
          }
        });
      }
      parts.push({ text: text || "Analyse cette image." });
    } else {
      parts.push({ text });
    }

    return { role, parts };
  });

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;
    const r = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents,
        generationConfig: {
          maxOutputTokens: 2048
        }
      }),
      signal: AbortSignal.timeout(90000)
    });

    const j = await r.json();
    if (!r.ok) {
      console.error("Gemini", r.status, j?.error?.message);
      return res.status(r.status === 429 ? 429 : 502).json({ error: "Le moteur IA est indisponible." });
    }

    const candidate = j?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const text = parts
      .filter(p => typeof p.text === "string" && !p.thought)
      .map(p => p.text)
      .join("");

    const truncated = candidate?.finishReason === "MAX_TOKENS";
    res.json({ text, truncated });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: "Le moteur IA est indisponible." });
  }
});

app.listen(env.PORT || 8080, () => console.log("EduSwatt server prêt"));
