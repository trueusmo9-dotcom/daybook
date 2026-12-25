# Daybook

Reminders, calendar and budget in one app, for your phone and computer. The code lives here. Your data lives in your own private database, never in this repository.

Open it without any setup and it runs as a preview on sample data. The steps below turn on sign-in, syncing and notifications.

## Setup

**1. Put the app online.** Create a public GitHub repository called `daybook` and add these files. In Settings > Pages, choose "Deploy from a branch", `main`, `/ (root)`. After a minute it is live at `https://trueusmo9-dotcom.github.io/daybook/`. Every later change to `main` updates that same link.

**2. Make the database.** Create a free project at supabase.com. In the SQL Editor, paste all of `supabase/setup.sql`, change the two values near the top (your Google email and your project address) and run it. Make those edits in Supabase only, not in this repository.

**3. Turn on Google sign-in.**
- In Google Cloud Console, create a project, fill in the OAuth consent screen, publish it, and create an OAuth client of type "Web application". Set its redirect address to `https://YOUR-PROJECT.supabase.co/auth/v1/callback`.
- In Supabase > Authentication > Providers, turn on Google and paste the client ID and secret. Turn the Email provider off.
- In Authentication > URL Configuration, set the Site URL and a Redirect URL to `https://trueusmo9-dotcom.github.io/daybook/`.

**4. Add the two server functions.** In Supabase > Edge Functions, create `send-alerts` and `log-purchase`, pasting each `index.ts` from `supabase/functions`. For both, turn **off** "Verify JWT". They check their own secret keys.

**5. Connect the app.** Put your project address and *publishable* key in `config.js`. Both are safe to publish. Never put the secret key there.

**6. On your iPhone.** Open the link in Safari, tap Share, then Add to Home Screen. Open Daybook from the icon, sign in, tap the settings icon, turn on notifications and send a test. It should arrive within a minute or two.

**7. Apple Pay logging (optional).** Settings > Set up Apple Pay logging walks you through the iPhone Shortcut.

## Good to know

- A free Supabase project can pause after about a week with little activity, and reminders stop while it is paused. Supabase emails a warning first.
- Free projects have no automatic backups. Settings > Copy a backup gives you everything as text.
- Repeating reminders are scheduled about 60 dates ahead and topped up when you open the app.
- Card payments and transfers between your own accounts are not counted as spending.
- Budget and mortgage figures are estimates, not financial advice. Tax rates are Ontario 2027, in `js/core.js`.

## Files

`js/core.js` dates, typing shortcuts, bank files and budget math (tests: `npm test`) · `js/store.js` saving and syncing · `js/app.js` screens · `sw.js` offline use and notifications · `supabase/` database and server functions
