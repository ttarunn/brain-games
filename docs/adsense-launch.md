# AdSense launch checklist

Technical preparation does not guarantee AdSense approval. Google decides.
Policies change: re-read the linked pages on the day you apply.

## 1. Fill in real details (no placeholders, nothing made up)

- `src/config/site.json`: publisher name and type (person or company), city,
  state, contact email, hosting provider.
- `astro.config.mjs`: the production domain in `site`.
- `npm run check:content:release` must pass. It fails while any placeholder,
  draft text or review note remains.
- Native-speaker review of all Hindi text; legal review of Privacy and Ads and
  cookies (India's DPDP Act 2023 and DPDP Rules 2025, and any other region
  you serve).

## 2. Decisions only the owner can make

- Is the site directed at children under 13 (or under 18 for India's DPDP
  rules)? If any part is, it must be declared and ads treated accordingly.
- Which regions to serve ads in. EEA, UK and Switzerland need a
  Google-certified CMP integrated with the IAB TCF before ads are served
  there. Set `eeaConsent: true` in `src/config/ads.ts` only once it is live.
- Whether to apply for H5 Games Ads (needs an approved AdSense account) before
  turning on the break between games.

## 3. When adding AdSense code (one change, together)

- Add the AdSense code to the page head and set `network: 'google-adsense'`
  in `src/config/ads.ts`. The Privacy and Ads and cookies pages then show
  Google's required disclosures. Review them against the current
  "Required content" page.
- Add `public/ads.txt` with the line AdSense gives you (it contains your
  publisher ID; don't guess it).
- Put ad units only in the existing `AdSlot` placeholders. Never inside the
  game area, the results screen, or the between-games dialog.
- Keep `breaks.enabled: false` unless H5 Games Ads (Ad Placement API,
  `adBreak()`) is approved; never put a display unit in the break dialog.
- Don't click your own ads, and don't ask anyone to.

## Official pages to check

- Eligibility: https://support.google.com/adsense/answer/9724
- Program policies: https://support.google.com/adsense/answer/48182
- Google Publisher Policies: https://support.google.com/adsense/answer/10502938
- Ad placement policies: https://support.google.com/adsense/answer/1346295
- Ads on game play pages: https://support.google.com/adsense/answer/2768340
- Required content (privacy policy): https://support.google.com/adsense/answer/1348695
- Consent for EEA, UK and Switzerland: https://support.google.com/adsense/answer/13554116
- H5 Games Ads: https://support.google.com/adsense/answer/9959170
- Site readiness: https://support.google.com/adsense/answer/7299563
