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

## Reset application data or load the default menu

Both commands use the configured `DATABASE_URL`. Back up any data you want to keep and stop the app before a full reset.

```sh
npm run db:reset -- --confirm
```

This clears users, login sessions, orders, order lines, events, categories, stations, items and custom settings. It restores the default currency and ticket header, and the next order number returns to 1. The schema, migration history and internal ID sequences are preserved. Run `npm run admin:create` to regain admin access.

```sh
npm run db:seed-menu
```

This loads the default products, prices, categories and stations from the existing seed migration. It requires an empty catalogue and leaves users, sales, events and settings alone. For an existing catalogue, use **Gestão → Definições → Repor menu original** to replace the active menu while keeping sales history.

## POS and sales

- The authenticated POS page is available at /.
- The catalogue is read from PostgreSQL through GET /api/catalog.
- POST /api/orders records an order transactionally, snapshots item details, deducts finite stock and advances the next order number.
- Order requests require a CSRF token and a UUID idempotency key.
- Successful checkout prepares one print ticket per preparation station (80 mm by default).
- The basket is held in the browser until checkout succeeds; it is not a persistent draft.

The order API and browser printing are implemented, but must be verified on the Alwaysdata deployment before operational use.

## Events and seasonal reporting

Administrators can create events under Gestão → Eventos, with a start and end date. Dates are inclusive and can cover one day or several days. Starting and ending an event are manual actions; only one event can be active at a time.

Every new order is linked to the active event at checkout. Orders created while no event is active remain under “Sem evento”. Closing an event does not change its historical orders. Event reports show completed-order revenue, order count and item quantity. Backups use format version 2 and include events and their order associations; version 1 backups remain restorable with their orders assigned to “Sem evento”.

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

## Association branding

Set `POS_APP_NAME` and `POS_APP_BADGE` in the website environment on Alwaysdata, or in your local `.env`, then restart the Node.js app. The name appears in the login, checkout and admin page titles and branding. The badge appears beside the name in checkout and admin. Use short initials for the badge.

The defaults are `POS` and `PV`. For the original installation, set `POS_APP_NAME=APFinzesPOS` and `POS_APP_BADGE=AP`. The ticket header is configured separately under Gestão → Definições. Existing backup files keep their format identifier for restore compatibility.


## Ticket appearance

In **Gestão → Definições → Aspeto das senhas**, administrators can configure the paper width (58 or 80 mm), font, station-title size, item size, detail/header size, spacing, item boldness, and whether to show the time. The preview updates as controls change. **Guardar aspeto** saves the layout for all operators; **Repor predefinições** restores the original styling in the preview (save to apply it). **Imprimir teste** prints a clearly marked example for two stations without creating an order or reducing stock.

The print dialog/printer driver must be configured for the corresponding roll width. The application preserves a 4 mm print margin and a page break between preparation stations; the selected width controls the printable content, not the physical printer's paper selection. Reprints use the current saved appearance; old orders retain their item data and original ticket header.

No migration is required: the layout is stored in the existing settings table, included in backups and automatically defaults for older installations, older backups and full resets. The default matches the original 80 mm ticket. General settings and ticket appearance are saved separately so appearance changes cannot overwrite the next order number.

Run `npm run check` and `npm test` before deployment. Verify both roll widths with the actual printer.

## Customer menu printing

Under **Gestão → Menu → Personalizar impressão**, choose A4 portrait or landscape, one/two/automatic columns (two for 10 or more active items), font, heading colour, and title/category/item-and-price text sizes. The live preview uses the actual active menu, not sample data. The event name remains the centred heading (or “Menu” if no event is active), with the configured application name as an optional subtitle. Prices use EUR and Portuguese formatting; inactive categories and items are excluded.

**Guardar formato** saves the layout for future menu prints. **Repor predefinições** changes the draft until saved; **Imprimir pré-visualização** prints the draft, while the existing **Imprimir menu** button prints the saved layout. The same renderer and CSS serve both actions and the preview. The preview shows the content at A4 scale; confirm page breaks, A4 orientation and scaling in the browser print dialog, especially for long menus. Menu formatting is separate from thermal ticket formatting.

No migration is required. The existing settings table stores `menu_print_layout`; it is included in backups and returns to defaults when missing or following a full reset. Printing does not change order numbers, stock or sales.
