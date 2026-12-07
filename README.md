# APFinzesPOS

A private, demonstration-only point-of-sale application for a Portuguese school parents association.

## Stack

- Node.js 24+
- Express 5
- PostgreSQL using `pg`
- Vanilla HTML, CSS and JavaScript
- Ordered SQL migrations

## Step 1 — application scaffold

The Express server serves the frontend from the same origin and exposes `GET /health`.

## Step 2 — database foundation

The initial migrations create users, PostgreSQL-backed sessions, menu categories, preparation stations, items, orders, historical order lines and application settings. The second migration inserts the original menu from the project specification.

### Local setup

1. Install Node.js 24 or newer and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Install dependencies with `npm install`.
4. Apply migrations with `npm run db:migrate`.
5. Start the server with `npm start`.

Do not commit `.env` or real credentials.

## Deployment

Use the Node.js website runtime and managed PostgreSQL database on Alwaysdata. Configure environment variables in the hosting control panel rather than committing secrets.
