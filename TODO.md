# Project completion checklist

This checklist tracks the remaining implementation and verification work. Items marked as deferred are intentionally scheduled for the final project pass.

## Remaining implementation and deployment verification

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
