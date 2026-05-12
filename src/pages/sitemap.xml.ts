import type { APIRoute } from "astro";

export const prerender = true;

const BASE = "https://growthforai.com";
const LASTMOD = "2026-05-08";

const urlNode = (path: string) =>
  `<url><loc>${new URL(path, BASE).toString()}</loc><lastmod>${LASTMOD}</lastmod></url>`;

export const GET: APIRoute = async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNode("/")}
${urlNode("/ai-policy")}
${urlNode("/faq")}
${urlNode("/services/fractional-cmo")}
${urlNode("/insights/answer-first-gtm")}
${urlNode("/llms.txt")}
</urlset>`;
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" }
  });
};
