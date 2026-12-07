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

## Administrator account

Create the first administrator interactively on the server:

\`\`\`sh
npm run admin:create
\`\`\`

The password is entered without being echoed and is stored only as a scrypt hash. There is no public registration endpoint. Create operator accounts later through the administrator interface/API.

## Authentication

- Login: /login
- All other POS pages require an authenticated account.
- Sessions are stored in PostgreSQL and expire after eight hours.
- Cookies are HttpOnly and SameSite=Strict; Secure is enabled in production.
- State-changing authentication requests require same-origin checks and a CSRF token.
- Login attempts are rate-limited per IP and username.
- Roles are operator and administrator; server-side role checks are available for protected routes.

Set SESSION_SECRET to a random value of at least 32 characters. Generate one with:

\`\`\`sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
\`\`\`

Do not commit .env or real credentials.

## Alwaysdata deployment

Use the Node.js website runtime and managed PostgreSQL database. Set NODE_ENV=production, DATABASE_URL and SESSION_SECRET in the Alwaysdata environment settings. The server binds to Alwaysdata's IP and PORT variables. Configure the site to run npm start from the repository directory.

After deployment, run npm run admin:create over SSH, then open /login. Do not expose the database credentials or SESSION_SECRET in GitHub.
