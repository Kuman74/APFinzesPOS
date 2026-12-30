# Project completion checklist

This checklist tracks the remaining implementation and verification work. Items marked as deferred are intentionally scheduled for the final project pass.

## Recently implemented

- [x] **Ticket appearance settings.** Admin controls for 58/80 mm paper, font, title/item/detail sizes, spacing, bold items and time visibility, with a live preview, defaults and a sample print that does not create sales or change stock. Saved in existing settings; local automated tests passed.

- [x] **Customer menu print layout.** A4 portrait/landscape, configurable type, heading colours, text sizes and one/two/automatic columns, with live preview, saved defaults and draft printing. Automated tests passed.

## Remaining implementation and deployment verification

- [ ] Verify customer menu printing on Alwaysdata and with an A4 printer/PDF: check save/reload, portrait and landscape, long menus, category headings, price alignment, print pagination, optional app subtitle and that thermal tickets are unaffected.

- [ ] Verify ticket appearance on Alwaysdata and the actual thermal printer: save/reload settings, check 58/80 mm output and station page breaks, restore defaults and confirm that test prints leave sales, stock and order numbering unchanged.

- [ ] Verify event lifecycle on Alwaysdata: create one-day and multi-day events, activate/close events, ensure only one event can be active, and confirm sales are assigned to the correct event.
- [ ] Verify event metrics: completed revenue, order count, item quantities, cancelled orders excluded, and sales without an active event.
- [ ] Verify event history and event associations survive backup/restore, including compatibility with version 1 backups.
- [ ] Verify the complete POS checkout flow on Alwaysdata: order creation, sequential order number, stock deduction, duplicate-submit protection and station ticket contents.
- [ ] Verify administrator workflows on Alwaysdata: category/product editing, stock changes, order cancellation and stock restoration, sales summaries and CSV export.
- [ ] Verify user management: create operator/admin accounts, reject duplicate usernames and weak passwords, change roles, reset passwords, deactivate/reactivate accounts, revoke existing sessions and protect the last active administrator.
- [ ] Review role permissions and error handling using both operator and administrator accounts.
- [ ] Review responsive layout and usability on desktop, tablet and touch-sized screens.
- [ ] Review deployment configuration, security settings, logs and documentation.
- [ ] Resolve the deferred thermal-ticket page-break / print-preview issue, if still required.
- [ ] Add localization for the login, POS and admin interfaces, including user-facing messages and locale-aware dates, numbers and currency. Keep Portuguese (Portugal) as the default.
- [ ] Improve sales analytics in the administration panel, including date and event filters, clearer sales summaries, and breakdowns by product and category.

## Future releases

### First release — payments and event rehearsal

- [ ] **Payment tracking and shift close.** Record Numerário, MB WAY or Multibanco when confirming a sale. At shift handover, show totals by payment method and compare expected cash with counted cash. Keep payment processing with the existing payment setup.
- [ ] **Test ticket.** The admin sample print is implemented in Gestão → Definições. Add a Caixa shortcut through the existing print flow without recording a sale or changing stock.
- [ ] **Event rehearsal.** Use the actual tablet and Zebra printer to take and record payments, cancel a sale, reprint a ticket and close the shift. Record where volunteers get stuck.

### Subsequent releases — checkout and menu operations

- [ ] **Sale lookup and reprint.** Let authorised staff search by receipt number and reprint a sale from a different device without creating a duplicate sale.
- [ ] **Basket recovery.** Restore an unfinished basket after a refresh, recheck prices and stock, and resolve the outcome of an interrupted submission before allowing a retry.
- [ ] **Quick stock adjustments.** Provide Repor stock, Marcar como esgotado and Voltar a disponibilizar in one view. Record who made each adjustment and why.
- [ ] **Duplicate an event menu.** Copy categories, products, prices and preparation stations from a previous event. Let organisers review prices and set opening stock before activation.
- [ ] **Product search and favourites.** Add product search to Gestão → Menu and let operators pin frequently sold products in Caixa.

### Revisit after the event rehearsal

- [ ] Evaluate whether a kitchen display or full offline sales would address problems observed at the event.

## Final acceptance test — backup and restore

**Keep this as the final project test. Do not treat backup/restore as verified until this checklist passes on the deployed application.**

- [ ] Use a non-production test dataset containing categories, products, finite and unlimited stock, custom settings, completed orders and a cancelled order.
- [ ] Record the current stock values, settings, next order number, order history and sales totals.
- [ ] Download a backup from the administrator panel and confirm that it is a valid JSON file.
- [ ] Change or remove test data, including stock and settings, and create a test order so the database differs from the backup.
- [ ] Restore the downloaded backup through the administrator panel.
- [ ] Confirm that categories, products, preparation stations, prices, stock values and active/inactive states match the backup.
- [ ] Confirm that settings and the next order number match the backup.
- [ ] Confirm that completed and cancelled orders, their historical line snapshots, totals and timestamps are restored.
- [ ] Confirm that database identity/sequence counters remain valid by creating a new category, product and order after restoration.
- [ ] Confirm that restored sales reports and CSV export match the restored order history.
- [ ] Test an invalid or incompatible backup and confirm that restoration is rejected without partially changing the database.
- [ ] Confirm that the restore operation is restricted to administrators and requires CSRF protection.
- [ ] Document the result and any limitations. Only mark backup/restore as verified after all checks pass.

**Safety:** perform restore tests only with disposable test data or a separate test database. Restoring a backup replaces the current menu, stock, settings and sales history.
