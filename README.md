# APFinzesPOS

A private, demonstration-only point-of-sale application for a Portuguese school parents association.

## Stack

- Node.js 24+
- Express 5
- PostgreSQL using pg
- Vanilla HTML, CSS and JavaScript
- Ordered SQL migrations
- PostgreSQL-backed login sessions

## Database setup

1. Configure DATABASE_URL in the environment.
2. Run npm install.
3. Run npm run db:migrate.

## POS and sales

- The authenticated POS page is available at /.
- The catalogue is read from PostgreSQL through GET /api/catalog.
- POST /api/orders records an order transactionally, snapshots item details, deducts finite stock and advances the next order number.
- Order requests require a CSRF token and a UUID idempotency key.
- Successful checkout prepares one 80 mm print ticket per preparation station.
- The basket is held in the browser until checkout succeeds; it is not a persistent draft.

The order API and browser printing are implemented, but must be verified on the Alwaysdata deployment before operational use.

## Administrator account

Create the first administrator interactively on the server with:

    npm run admin:create

The password is entered without being echoed and is stored only as a scrypt hash. There is no public registration endpoint. Manage operator and administrator accounts in the administrator interface under Utilizadores. Administrators can create accounts, change roles, activate/deactivate accounts and reset passwords.

## Authentication

- Login: /login
- All other POS pages require an authenticated account.
- Sessions are stored in PostgreSQL and expire after eight hours.
- Cookies are HttpOnly and SameSite=Strict; Secure is enabled in production.
- State-changing authentication requests require same-origin checks and a CSRF token.
- Login attempts are rate-limited per IP and username.
- Roles are operator and administrator; server-side role checks are available for protected routes.

Set SESSION_SECRET to a random value of at least 32 characters. Generate one with:

    node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"

Do not commit .env or real credentials.

## Alwaysdata deployment

Use the Node.js website runtime and managed PostgreSQL database. Set NODE_ENV=production, DATABASE_URL and SESSION_SECRET in the Alwaysdata environment settings. The server binds to Alwaysdata's IP and PORT variables. Configure the site to run npm start from the repository directory.

After deployment, run npm run admin:create over SSH, then open /login. Do not expose the database credentials or SESSION_SECRET in GitHub.
