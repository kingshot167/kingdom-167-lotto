# Kingdom 167 Side Events

Single-page Kingshot event registration and cycle lotto, built with React, Vite, Cloudflare Pages Functions, and D1. Player selection and display data are sourced from MightPulse; governor ID is the stable signup and draw identity.

## D1 migrations

Apply any pending schema updates from the repository root:

```sh
npx wrangler d1 migrations apply drawday-events --remote --config wrangler.toml
```

The player directory and ID-based signups require migration `0003_player_directory.sql`.

## MightPulse secret

In Cloudflare, open Workers & Pages > `kingdom-167-lotto` > Settings > Variables and Secrets. Add an encrypted Production secret named `MIGHTPULSE_API_KEY`, save, then redeploy. Keep the key out of this repository and the browser app.

The directory refreshes once every 24 hours from Kingdom 167's alliance-power rankings and each returned alliance roster. MightPulse limits the alliance ranking response to 100 rows; if the kingdom has more alliances, the site flags the directory as partial.

## Local development

```sh
npm install
npm run dev
```

For database-backed local development, configure a local D1 binding and a local secret using Wrangler's `.dev.vars` file (do not commit it).

