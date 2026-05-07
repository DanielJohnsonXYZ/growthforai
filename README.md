# Growth For AI

Static marketing site for Growth For AI, hosted on Cloudflare Pages with a Cloudflare-native referral waitlist.

## Local development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The production output is written to `dist/`.

## Cloudflare Pages settings

- Repository: `DanielJohnsonXYZ/growthforai`
- Production branch: `main`
- Build command: `npm run build`
- Build output directory: `dist`
- Project name: `growthforai`

Every push to `main` triggers a Cloudflare Pages production deploy.

## Referral waitlist

The waitlist uses:

- `functions/api/waitlist.js` for signup/status API routes
- `public/waitlist.js` for the browser form and share-link UI
- Cloudflare D1 database: `growthforai-waitlist`
- Pages binding: `WAITLIST_DB`

The D1 table is `waitlist_signups`. Each signup receives a unique referral code and share link like `https://growthforai.com/?ref=CODE`.

## Waitlist emails

The waitlist sends two transactional emails when email env vars are configured:

- Welcome email: position + referral link
- Referral confirmation email: updated position + share link

Cloudflare Pages environment variables:

- `RESEND_API_KEY`: Resend API key
- `WAITLIST_FROM_EMAIL`: verified sender, for example `Growth For AI <waitlist@growthforai.com>`
- `WAITLIST_REPLY_TO`: optional reply-to address

Email sending fails open: waitlist signup still succeeds if email is not configured or the provider is temporarily unavailable.
