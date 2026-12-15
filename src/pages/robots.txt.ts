import type { APIRoute } from 'astro';

// Open question in the design doc: whether to allow AI search crawlers.
// Default here: allow all crawlers. To opt a crawler out, add a block such as
//   User-agent: <crawler name>
//   Disallow: /
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://example.com');
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', base).href}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
