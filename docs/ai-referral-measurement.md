# AI referral measurement conventions

This site emits `ai_referral_session` in the browser `dataLayer` when UTM tags or referrer detection indicate AI-assistant traffic.

## Event fields

- `event`: `ai_referral_session`
- `ai_source`
- `ai_medium`
- `ai_referrer_host`
- `page_path`
- `page_location`

## Suggested dashboard

- AI sessions by source
- Landing pages
- Conversion actions (define project-specific conversions as implementation grows)

## Query starter

```sql
SELECT
  event_date,
  ai_source,
  page_path,
  COUNT(*) AS ai_referrals
FROM events
WHERE event_name = 'ai_referral_session'
GROUP BY 1,2,3
ORDER BY event_date DESC;
```

## Manual setup

1. Map custom parameters in GTM/GA4.
2. Use AI-tagged campaign URLs with `utm_medium=ai` and explicit `utm_source`.
3. Add conversion events once forms/CTAs are instrumented.
