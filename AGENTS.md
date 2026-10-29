# Rasaji project notes

Rasaji is a React and TypeScript recipe catalogue backed by an Express API and PostgreSQL through Prisma.

## Project layout

- `src/` contains the frontend.
- `server.js` contains the API and session authentication.
- `prisma/` contains the PostgreSQL schema and migrations.
- `scripts/` contains recipe import/export and database maintenance commands.

## Data and integrations

- Search only uses recipes stored in the configured database.
- There is no AI provider, web scraper, payment flow, product stock, or QRIS integration.
- Recipe data is not bundled. Import a curated JSON file with `npm run db:import -- <file>`.
- Do not commit `.env`, credentials, local databases, or generated build output.

## Local development

- Configure `DATABASE_URL` and `SESSION_SECRET` in the root `.env`.
- `npm start` runs the API on port 8080.
- `npm run dev` runs Vite on port 5173 and proxies `/api` to the API server.
- `npm run build` builds the frontend.
