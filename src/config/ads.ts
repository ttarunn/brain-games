// Ad placement settings. No ad network or script is loaded anywhere; these
// control where labelled placeholders appear.
//
// Allowed placements:
//  - Between groups of game cards (home, library, skill pages).
//  - On suitable content pages (about, accessibility, game-page text).
//  - An optional break between completed games, with an obvious Continue
//    and close. Never during a round, never before the visit's first
//    completed rounds, and never required to keep playing.
//
// Real full-screen ads between games need approval for Google's H5 Games Ads
// programme; until then the break only shows a placeholder. Set
// breaks.enabled to false to remove the break entirely.
export interface AdBreakConfig {
  enabled: boolean;
  minCompletedRounds: number;
  everyCompletedRounds: number;
}

export const adConfig: { readonly breaks: Readonly<AdBreakConfig> } = {
  breaks: {
    enabled: true,
    /** Completed rounds in this visit before the first break can appear. */
    minCompletedRounds: 2,
    /** After a break, at least this many more completed rounds before the next. */
    everyCompletedRounds: 2,
  },
};
