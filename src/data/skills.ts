// The eight skill groups. Colours are design tokens (see src/styles/tokens.css);
// names, intros and descriptions live per language in src/content/skills/.
export const skillIds = [
  'memory',
  'attention',
  'pattern',
  'logic',
  'spatial',
  'planning',
  'numbers',
  'words',
] as const;

export type SkillId = (typeof skillIds)[number];

export function isSkillId(value: string | undefined): value is SkillId {
  return !!value && (skillIds as readonly string[]).includes(value);
}
