const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

const cleanText = (value, max = 120) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, max);

const emailLooksValid = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const makeCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
};

const hashIp = async (request) => {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const data = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
};

async function findSignup(db, email) {
  return db
    .prepare("SELECT id, email, name, company, stage, referral_code, referred_by, created_at FROM waitlist_signups WHERE email = ?")
    .bind(email)
    .first();
}

async function buildStatus(db, signup, origin) {
  const referralCode = signup.referral_code;
  const [referralsRow, aheadRow, totalRow] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS count FROM waitlist_signups WHERE referred_by = ?").bind(referralCode).first(),
    db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM waitlist_signups candidate
         WHERE (
           (SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by = candidate.referral_code) >
           (SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by = ?)
         ) OR (
           (SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by = candidate.referral_code) =
           (SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by = ?)
           AND candidate.created_at < ?
         )`
      )
      .bind(referralCode, referralCode, signup.created_at)
      .first(),
    db.prepare("SELECT COUNT(*) AS count FROM waitlist_signups").first(),
  ]);

  const referrals = Number(referralsRow?.count || 0);
  const position = Number(aheadRow?.count || 0) + 1;
  const total = Number(totalRow?.count || 0);

  return {
    email: signup.email,
    name: signup.name,
    company: signup.company,
    stage: signup.stage,
    referralCode,
    referralLink: `${origin}/?ref=${encodeURIComponent(referralCode)}`,
    referrals,
    position,
    total,
    rewards: [
      { referrals: 1, label: "Priority application review", unlocked: referrals >= 1 },
      { referrals: 3, label: "Bonus GTM teardown template", unlocked: referrals >= 3 },
      { referrals: 5, label: "Early cohort interview slot", unlocked: referrals >= 5 },
      { referrals: 10, label: "Private founder teardown invite", unlocked: referrals >= 10 },
    ],
  };
}

export async function onRequestPost({ request, env }) {
  if (!env.WAITLIST_DB) return json({ error: "Waitlist database is not configured." }, 500);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Invalid JSON payload." }, 400);
  }

  const email = normalizeEmail(payload.email);
  if (!emailLooksValid(email)) return json({ error: "Add a valid email address." }, 400);

  const origin = new URL(request.url).origin;
  const name = cleanText(payload.name, 80);
  const company = cleanText(payload.company, 100);
  const stage = cleanText(payload.stage, 60);
  const rawReferral = cleanText(payload.ref, 24).toUpperCase();
  const userAgent = cleanText(request.headers.get("user-agent"), 240);
  const ipHash = await hashIp(request);

  const existing = await findSignup(env.WAITLIST_DB, email);
  if (existing) return json(await buildStatus(env.WAITLIST_DB, existing, origin));

  let referredBy = null;
  if (rawReferral) {
    const referrer = await env.WAITLIST_DB
      .prepare("SELECT referral_code, email FROM waitlist_signups WHERE referral_code = ?")
      .bind(rawReferral)
      .first();
    if (referrer && referrer.email !== email) referredBy = referrer.referral_code;
  }

  let signup;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const referralCode = makeCode();
    try {
      await env.WAITLIST_DB
        .prepare(
          `INSERT INTO waitlist_signups (email, name, company, stage, referral_code, referred_by, user_agent, ip_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(email, name || null, company || null, stage || null, referralCode, referredBy, userAgent || null, ipHash)
        .run();
      signup = await findSignup(env.WAITLIST_DB, email);
      break;
    } catch (error) {
      if (!String(error?.message || error).includes("UNIQUE")) throw error;
    }
  }

  if (!signup) return json({ error: "Could not create a referral code. Try again." }, 500);
  return json(await buildStatus(env.WAITLIST_DB, signup, origin), 201);
}

export async function onRequestGet({ request, env }) {
  if (!env.WAITLIST_DB) return json({ error: "Waitlist database is not configured." }, 500);

  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get("email"));
  if (!emailLooksValid(email)) return json({ error: "Add a valid email address." }, 400);

  const signup = await findSignup(env.WAITLIST_DB, email);
  if (!signup) return json({ error: "No waitlist signup found for that email." }, 404);

  return json(await buildStatus(env.WAITLIST_DB, signup, url.origin));
}
