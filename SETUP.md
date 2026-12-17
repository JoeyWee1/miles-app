# Setup

1. **Make this repo public** (Settings → General → Danger zone → Change visibility). GitHub
   Pages on a free account needs a public repo. No data is ever stored here.
2. **Turn on Pages**: Settings → Pages → Source: *Deploy from a branch*, Branch: `main`, folder
   `/ (root)`. The app appears at https://joeywee1.github.io/miles-app/ after a minute.
3. **Token**: on GitHub go to Settings → Developer settings → Fine-grained tokens, open the
   token you use for the expenses and travel apps, and add **miles-data** to its repository
   access (Contents: Read and write). The Redeem tab also reads **travel-data**, which that token
   already covers. The app copies that token from the other apps on the
   same device the first time it opens.
4. Open the app, check **Settings**, then add each program from the Overview page.
5. On a phone: browser menu → *Add to Home screen*.

The miles-data repo has a reminder Action that opens an issue on the 1st and 15th of the
month when something needs attention in the next 90 days, so GitHub notifies you.
