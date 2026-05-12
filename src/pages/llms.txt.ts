import type { APIRoute } from "astro";

export const prerender = true;

export const GET: APIRoute = async () => {
  const body = `# Growth for AI

Growth for AI helps AI-native teams build answer-first GTM systems with evidence and provenance.

## Core pages
- https://growthforai.com/services/fractional-cmo
- https://growthforai.com/faq
- https://growthforai.com/insights/answer-first-gtm
- https://growthforai.com/ai-policy
`;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
};
