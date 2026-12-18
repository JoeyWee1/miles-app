# Jeeves Miles

A dashboard for airline miles and elite status. Your data lives in a separate private repo,
[miles-data](https://github.com/JoeyWee1/miles-data); this repo is code only, served by
GitHub Pages at **https://joeywee1.github.io/miles-app/**. It works like the expenses and
travel apps: vanilla JS, no build step, installable on Android, iPhone and the PC, and every
change is a commit to the data repo so all devices (and Jeeves on OpenClaw) stay in step.

Programmes: Malaysia Airlines **Enrich**, Aer Lingus **AerClub**, **Finnair Plus**, **Iberia Club**, **Qatar Privilege Club**,
**SAS EuroBonus**, **United MileagePlus**, **Alaska Atmos Rewards**, **British Airways Club**
and **Cathay** (Asia Miles).

- **Overview**: balance per programme, your Avios pool (Aer Lingus + Finnair + Iberia; BA and Qatar Avios are kept separate), and when miles
  expire. Expiry follows each program's rule: on inactivity (BA, Aer Lingus, Iberia, Qatar: 36 months;
  Finnair and Cathay: 18 months), fixed 3-year batches (Enrich), by year (EuroBonus: end of the 4th year
  after earning), or never (United, Atmos). **Activity today** resets the clock in one tap.
- **Status**: tier, tier end date, and what is still needed this qualification period to keep
  your tier and to reach the next one, with progress bars and days left.
- **Needs attention**: miles expiring, statuses ending and points still needed, soonest first.
- **Redeem**: set where you are ("KL", or use your location) and it suggests award flights to the
  places saved in your travel app, grouped by nearest airport, with what each programme charges and
  whether your balance covers it (one way or return, by cabin). Aer Lingus, Finnair and Iberia Avios
  are one pool and show only the cheapest itinerary across the three (including Vueling and Loganair
  rewards); BA and Qatar Avios are separate buckets. Revolut RevPoints are kept as their own balance
  and shown as "+ N RevPoints converted" on the programmes they can move to. Miles that expire soon are suggested first. Check any other destination too. Ideas are ranked
  by how easily your balances cover them (or toggle to most saved places, or most still to do: places not seen yet plus ones marked need to return in the travel app). Award tables live
  in miles-data/awards.json and refresh automatically each month.
  Each card has a progress bar toward its closest option: your own points, then RevPoints in a
  lighter shade.
- **Redemptions**: log each award you book (points and RevPoints used, the cash price of the same
  ticket, and taxes and fuel surcharges paid). It shows the value you got per point and your
  average per programme: Avios in pence, United and Alaska in US cents, Enrich in MYR sen. Other
  currencies are converted with travel-data/fx.json. Logging takes the points off your balances.
- **Rules**: every threshold and expiry rule with its source link and the date it was checked.

See [SETUP.md](SETUP.md) for the steps to turn it on.

`miles-core.js`, `awards-core.js` and `airports.json` are shared with the CLI in miles-data (`tools/`).
If you change one, copy it to the other. `airports.json` comes from OurAirports (public domain). Programme rules live at the top of that file.
