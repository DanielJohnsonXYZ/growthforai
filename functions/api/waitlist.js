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

const escapeHtml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const emailEnabled = (env) => Boolean(env.RESEND_API_KEY && env.WAITLIST_FROM_EMAIL);

async function sendEmail(env, { to, subject, text, html }) {
  if (!emailEnabled(env)) return { skipped: true, reason: "missing email env vars" };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.WAITLIST_FROM_EMAIL,
      to,
      subject,
      text,
      html,
      reply_to: env.WAITLIST_REPLY_TO || "daniel@wescalestartups.com",
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    console.error("waitlist email failed", response.status, body);
    return { ok: false, status: response.status };
  }

  return { ok: true };
}

async function findSignup(db, email) {
  return db
    .prepare("SELECT id, email, name, company, stage, referral_code, referred_by, created_at FROM waitlist_signups WHERE email = ?")
    .bind(email)
    .first();
}

async function findSignupByCode(db, code) {
  return db
    .prepare("SELECT id, email, name, company, stage, referral_code, referred_by, created_at FROM waitlist_signups WHERE referral_code = ?")
    .bind(code)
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

const toClientStatus = (status) => ({
  position: status.position,
  referrals: status.referrals,
  total: status.total,
  referralLink: status.referralLink,
  rewards: status.rewards || [],
  email: status.email,
  name: status.name,
  company: status.company,
  stage: status.stage,
  referralCode: status.referralCode,
});

function welcomeEmail(status) {
  const name = status.name ? escapeHtml(status.name) : "there";
  const link = escapeHtml(status.referralLink);
  return {
    subject: `You're #${status.position} on the Growth For AI waitlist`,
    text: `Hi ${status.name || "there"},\n\nYou're on the Growth For AI waitlist.\n\nCurrent position: #${status.position}\nReferral link: ${status.referralLink}\n\nShare it with relevant AI founders. Confirmed signups through your link move you up the queue.\n\nDaniel`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.55;color:#10120f;max-width:620px">
        <p>Hi ${name},</p>
        <p>You're on the Growth For AI waitlist.</p>
        <p><strong>Current position:</strong> #${status.position}<br><strong>Your referral link:</strong> <a href="${link}">${link}</a></p>
        <p>Share it with relevant AI founders. Confirmed signups through your link move you up the queue.</p>
        <p>Daniel</p>
      </div>`,
  };
}

function referralEmail(status) {
  const link = escapeHtml(status.referralLink);
  return {
    subject: `New referral confirmed - you're now #${status.position}`,
    text: `Good news - someone joined Growth For AI through your referral link.\n\nCurrent position: #${status.position}\nConfirmed referrals: ${status.referrals}\nShare link: ${status.referralLink}\n\nDaniel`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.55;color:#10120f;max-width:620px">
        <p>Good news - someone joined Growth For AI through your referral link.</p>
        <p><strong>Current position:</strong> #${status.position}<br><strong>Confirmed referrals:</strong> ${status.referrals}<br><strong>Share link:</strong> <a href="${link}">${link}</a></p>
        <p>Daniel</p>
      </div>`,
  };
}

async function sendWelcomeEmail(env, status) {
  const email = welcomeEmail(status);
  return sendEmail(env, { to: status.email, ...email });
}

async function sendReferralConfirmationEmail(env, status) {
  const email = referralEmail(status);
  return sendEmail(env, { to: status.email, ...email });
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
  if (!name) return json({ error: "Add your name." }, 400);
  if (!company) return json({ error: "Add your company or project." }, 400);
  const rawReferral = cleanText(payload.ref, 24).toUpperCase();
  const userAgent = cleanText(request.headers.get("user-agent"), 240);
  const ipHash = await hashIp(request);

  const existing = await findSignup(env.WAITLIST_DB, email);
  if (existing) {
    const existingStatus = await buildStatus(env.WAITLIST_DB, existing, origin);
    return json(toClientStatus(existingStatus));
  }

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

  const status = await buildStatus(env.WAITLIST_DB, signup, origin);
  const emailTasks = [sendWelcomeEmail(env, status)];

  if (referredBy) {
    const referrer = await findSignupByCode(env.WAITLIST_DB, referredBy);
    if (referrer) {
      const referrerStatus = await buildStatus(env.WAITLIST_DB, referrer, origin);
      emailTasks.push(sendReferralConfirmationEmail(env, referrerStatus));
    }
  }

  await Promise.allSettled(emailTasks);
  return json(toClientStatus(status), 201);
}

export async function onRequestGet({ request, env }) {
  if (!env.WAITLIST_DB) return json({ error: "Waitlist database is not configured." }, 500);

  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get("email"));
  if (!email) {
    const totalRow = await env.WAITLIST_DB.prepare("SELECT COUNT(*) AS count FROM waitlist_signups").first();
    return json({ total: Number(totalRow?.count || 0) });
  }
  if (!emailLooksValid(email)) return json({ error: "Add a valid email address." }, 400);

  const signup = await findSignup(env.WAITLIST_DB, email);
  if (!signup) return json({ error: "No waitlist signup found for that email." }, 404);

  const status = await buildStatus(env.WAITLIST_DB, signup, url.origin);
  return json(toClientStatus(status));
}
