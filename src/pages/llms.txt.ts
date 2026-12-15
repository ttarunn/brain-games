import type { APIRoute } from 'astro';
import { localePath } from '../i18n/locales';
import { gameText, indexableGamesIn, skillTexts } from '../content';
import { useTranslations } from '../i18n/t';

// Optional plain-text map of the site for AI assistants. Cheap and harmless;
// not proven to help. Lists English pages, which link to their Hindi versions.
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://example.com');
  const abs = (p: string) => new URL(p, base).href;
  const t = useTranslations('en');
  const skills = skillTexts('en');
  const lines = [
    `# ${t('site.name')}`,
    '',
    `> ${t('landing.description')} Games practise a skill; they don't measure or improve intelligence.`,
    '',
    '## Games',
    ...indexableGamesIn('en').map((g) => {
      const text = gameText('en', g.slug)!;
      return `- [${text.name}](${abs(localePath('en', `games/${g.slug}`))}): ${text.pitch} Skill: ${skills[g.group].name}. Also in Hindi: ${abs(localePath('hi', `games/${g.slug}`))}`;
    }),
    '',
    '## Common questions',
    ...(['account', 'free', 'ads', 'languages', 'download', 'claims'] as const).map((k) => `- ${t(`faq.${k}.q`)} ${t(`faq.${k}.a`)}`),
    '',
    '## About',
    `- [About](${abs(localePath('en', 'about'))})`,
    `- [Privacy](${abs(localePath('en', 'privacy'))})`,
    `- [Ads and cookies](${abs(localePath('en', 'ads-and-cookies'))})`,
    `- [Accessibility](${abs(localePath('en', 'accessibility'))})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
