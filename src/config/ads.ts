// Ad placement settings. No ad network or script is loaded anywhere; these
// control where labelled placeholders appear.
//
// Allowed placements:
//  - Between groups of game cards (home, library, skill pages).
//  - On suitable content pages (about, accessibility, game-page text).
//  - An optional break between completed games, with an obvious Continue
//    and close. Never during a round, never before the visit's first
//    completed rounds, and never required to keep playing. Off by default:
//    see below.
//
// The break between games is a full-screen placement. Google allows those
// only through H5 Games Ads (the Ad Placement API, adBreak()), a separate
// by-application product that needs an approved AdSense account. A normal
// display ad unit must never be put in this dialog: ordinary AdSense ads are
// not allowed on screens used for alerts, navigation or "behavioral purposes".
// So the break stays off until H5 Games Ads access is granted. To preview the
// placement while developing, run in the browser console:
//   sessionStorage.setItem('bg.preview.adBreak', '1')
//
// `network` says which ad network is live. It drives the disclosures on the
// Privacy and Ads and cookies pages, so the text always matches the code:
//   null              no ad network; no ad code anywhere (today)
//   'google-adsense'  AdSense code is on the pages (set this in the same
//                     change that adds the code, never later)
// `eeaConsent` must be true before ads are served to visitors in the EEA, the
// UK or Switzerland: Google requires a Google-certified consent platform
// (CMP) integrated with the IAB TCF there.
export type AdNetwork = null | 'google-adsense';

export interface AdBreakConfig {
  enabled: boolean;
  minCompletedRounds: number;
  everyCompletedRounds: number;
}

export const adConfig: {
  readonly network: AdNetwork;
  readonly eeaConsent: boolean;
  readonly breaks: Readonly<AdBreakConfig>;
} = {
  network: null,
  eeaConsent: false,
  breaks: {
    enabled: false,
    /** Completed rounds in this visit before the first break can appear. */
    minCompletedRounds: 2,
    /** After a break, at least this many more completed rounds before the next. */
    everyCompletedRounds: 2,
  },
};
