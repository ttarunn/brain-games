import type { APIRoute } from 'astro';

// Decision (design doc, open question 2): allow AI search crawlers, for
// visibility in AI answers (GEO). Crawler names checked December 2026 against
// each company's own documentation; review them every few months.
//
// AI search and answer crawlers: explicitly allowed. They index or fetch pages
// to answer questions and can cite and link the site.
const AI_SEARCH = [
  'OAI-SearchBot', // ChatGPT search
  'ChatGPT-User', // fetches a page when a ChatGPT user asks
  'Claude-SearchBot', // Claude search
  'Claude-User', // fetches a page when a Claude user asks
  'PerplexityBot', // Perplexity answers
  'Perplexity-User',
];

// Crawlers that collect content for model training only. Allowed for now
// (the "*" group below). Set BLOCK_TRAINING to true to opt out of training
// without affecting search or AI answers.
const BLOCK_TRAINING = false;
const AI_TRAINING_ONLY = [
  'GPTBot', // OpenAI training
  'ClaudeBot', // Anthropic training
  'Applebot-Extended', // Apple Intelligence training (Siri and Spotlight unaffected)
  'CCBot', // Common Crawl
  'meta-externalagent', // Meta AI training
  'Bytespider', // ByteDance
];
// Google-Extended is deliberately not in the training list: it also controls
// whether Gemini can use pages to ground its answers, which matters for GEO.
// It never affects Google Search or AI Overviews.

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://example.com');
  const lines = [
    '# Search engines and everyone else',
    'User-agent: *',
    'Allow: /',
    '',
    '# AI search and answer crawlers: allowed',
    ...AI_SEARCH.map((ua) => `User-agent: ${ua}`),
    'Allow: /',
    '',
  ];
  if (BLOCK_TRAINING) {
    lines.push('# AI training-only crawlers: opted out', ...AI_TRAINING_ONLY.map((ua) => `User-agent: ${ua}`), 'Disallow: /', '');
  }
  lines.push(`Sitemap: ${new URL('/sitemap.xml', base).href}`, '');
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
