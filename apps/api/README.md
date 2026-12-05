# ORTOMED database

The API uses Node.js 20+, mysql2 and MySQL 8.4 with InnoDB and utf8mb4.
The Docker configuration exposes MySQL on 127.0.0.1:3308 and sets UTC as the
server time zone. The API listens on 127.0.0.1:3180 by default.

## Local setup

Set ORTOMED_DB_PASSWORD and ORTOMED_DB_ROOT_PASSWORD in PowerShell before
starting Docker. Use distinct passwords. Create apps/api/.env from
apps/api/.env.example, fill in the database password and set ADMIN_API_KEY
to a random secret of at least 20 characters. Percent-encode reserved URL
characters in the password in DATABASE_URL.

From the repository root:

```powershell
docker compose -f docker-compose.ortomed-api.yml up -d --wait
npm --prefix apps/api install
npm --prefix apps/api run check
Set-Location apps/api
node --env-file=.env src/server.js
```

From a second terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:3180/api/v1/health
```

Docker applies the SQL files in numeric order when creating the MySQL volume.
For an existing MySQL volume, apply new SQL files explicitly using the MySQL
client with the application database selected and the connection in UTC.
Initialization creates the CENTRAL location and empty business tables.
An existing PostgreSQL volume requires a separate export/import.

## Tables and application coverage

| SQL | Domains | Use |
| --- | --- | --- |
| 001_init.sql | Online orders, lines, reservations and stock events | Current API |
| 002_warehouse_documents.sql | Locations, per-variant balances, receipts, transfers, returns, sales and movements | Current API |
| 003_application.sql | RO/RU catalog, customers, partners, employees, order fulfillment, branch sales, cash shifts, consignment, inventory counts, medical collaboration, content, notifications and audit | Schema for integrating the browser demo screens |

Catalog variants are identified by SKU, size and side. The warehouse balance
adds a location to that key. Order and receipt lines hold historical prices,
and medical receipts retain the rate applied at sale time. Financial values
use DECIMAL in MDL. Content translation rows store ordered content blocks
in JSON and reference images by URL. Report queries can aggregate the
underlying orders, movements, cashier receipts and payroll rows by period.

The existing web checkout and admin screens still use browser demo data.
The live API currently has two independently seeded ledgers: inventory for
online reservations, and warehouse_balances for location-based documents.
Before wiring checkout to warehouse stock, reconcile existing balances,
map size-only items to explicit variants, and make warehouse_balances the
shared source for reservations, shipments and transfers. Keep the browser
cart and language preference local. Import business records only from an
explicitly selected export, because different browser profiles may contain
different demo data.

## Transaction rules

- A unique idempotency key protects order and warehouse-document creation.
  Retrying the same request returns its existing record. Reusing the key
  with a different payload returns HTTP 409.
- Creating an order reserves all its lines atomically. Shipping consumes
  both the reservation and physical stock. Cancelling releases the reservation.
- Dispatch debits the source. Receiving locks the document and credits the
  destination once. Stock updates enforce available quantity inside SQL.
- The future branch receipt flow must commit its stock document, receipt
  lines and refund movement together. Check return quantities against the
  original receipt lines and any earlier returns while holding a row lock.
- The future inventory count flow should lock affected balances, check the
  expected quantities and reservations, and record stock adjustments before
  closing the count. The current warehouse API has no adjustment operation.
- A cash shift is unique per location while open. A payroll statement is
  unique per collaborator and month. Persist the audit event with the
  operation it describes.
