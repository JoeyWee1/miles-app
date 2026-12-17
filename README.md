# Jeeves Miles

A dashboard for airline miles and elite status. Your data lives in a separate private repo,
[miles-data](https://github.com/JoeyWee1/miles-data); this repo is code only, served by
GitHub Pages at **https://joeywee1.github.io/miles-app/**. It works like the expenses and
travel apps: vanilla JS, no build step, installable on Android, iPhone and the PC, and every
change is a commit to the data repo so all devices (and Jeeves on OpenClaw) stay in step.

Programs: Malaysia Airlines **Enrich**, Aer Lingus **AerClub**, **Qatar Privilege Club**,
**SAS EuroBonus**, **United MileagePlus**, **Alaska Atmos Rewards**, **British Airways Club**
and **Cathay** (Asia Miles).

- **Overview**: balance per program, total Avios across BA / Aer Lingus / Qatar, and when miles
  expire. Expiry follows each program's rule: on inactivity (BA, Aer Lingus, Qatar: 36 months;
  Cathay: 18 months), fixed 3-year batches (Enrich), by year (EuroBonus: end of the 4th year
  after earning), or never (United, Atmos). **Activity today** resets the clock in one tap.
- **Status**: tier, tier end date, and what is still needed this qualification period to keep
  your tier and to reach the next one, with progress bars and days left.
- **Needs attention**: miles expiring, statuses ending and points still needed, soonest first.
- **Rules**: every threshold and expiry rule with its source link and the date it was checked.

See [SETUP.md](SETUP.md) for the steps to turn it on.

`miles-core.js` is shared with the CLI in miles-data (`tools/miles-core.mjs`). If you change
one, copy it to the other. Program rules live at the top of that file.
