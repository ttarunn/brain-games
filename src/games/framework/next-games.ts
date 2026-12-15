// Chooses up to three next-game suggestions. The player always picks; nothing
// opens on its own. Pure function, so it is unit-tested directly.
import type { NextSlot } from './events';

export interface NextCandidate {
  id: string;
  name: string;
  skill: string;
  skillName: string;
  minutes: string;
  url: string;
}

export interface NextPick {
  candidate: NextCandidate;
  slot: NextSlot;
}

export function pickNextGames(options: {
  currentId: string;
  currentSkill: string;
  related: string[];
  candidates: NextCandidate[];
  played: string[];
  max?: number;
}): NextPick[] {
  const { currentId, currentSkill, related, candidates, played, max = 3 } = options;
  const others = candidates.filter((c) => c.id !== currentId);
  const picks: NextPick[] = [];
  const add = (c: NextCandidate | undefined, slot: NextSlot) => {
    if (c && picks.length < max && !picks.some((p) => p.candidate.id === c.id)) picks.push({ candidate: c, slot });
  };
  const playedSet = new Set(played);

  add(others.find((c) => c.skill === currentSkill), 'same_skill');
  const relatedOther = related
    .map((id) => others.find((c) => c.id === id && c.skill !== currentSkill))
    .find(Boolean);
  add(relatedOther ?? others.find((c) => c.skill !== currentSkill), 'other_skill');
  add(others.find((c) => !playedSet.has(c.id) && !picks.some((p) => p.candidate.id === c.id)), 'new_to_you');
  for (const c of others) add(c, c.skill === currentSkill ? 'same_skill' : 'other_skill');
  return picks;
}
