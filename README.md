# Drawday

A small event registration and random winner draw site. The React frontend is built with Vite; Cloudflare Pages Functions provide a shared API backed by D1.

## Run locally

```sh
npm install
npm run dev
```

The UI works locally, but event data requires Cloudflare Pages Functions and a D1 database. To run the full app locally, configure a D1 database binding and use Wrangler's Pages dev server.

## Cloudflare setup

1. Create a D1 database named `drawday-events` in Cloudflare.
2. Replace `REPLACE_WITH_D1_DATABASE_ID` in `wrangler.toml` with the database ID.
3. Apply the schema: `npx wrangler d1 migrations apply drawday-events --remote`.
4. Install dependencies and build: `npm install` then `npm run build`.
5. Connect the GitHub repository to Cloudflare Pages. Set the build command to `npm run build` and the output directory to `dist`. Keep the D1 binding named `DB` in the production and preview environments.

To test against a local D1 database, run `npx wrangler d1 migrations apply drawday-events --local`, then `npx wrangler pages dev dist`.

## Data model

- `events`: title, optional description/date, and open/drawn status.
- `entries`: one name per event (case-insensitive duplicate check).
- `draws`: immutable winner record and draw timestamp.

Winner selection runs in D1 with SQL `RANDOM()`; the browser never selects the winner. For this temporary public site, event creation and draws are open actions. Add organiser authentication or a private admin control before using it for sensitive or valuable prizes.
