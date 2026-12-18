# 中醫診所管理系統 · TCM Clinic Manager

A self-contained clinic management web app for a Traditional Chinese Medicine practice.
Zero dependencies — only Node.js (v22+, uses the built-in node:sqlite module).

## Run

```
node server.js
```

Then open http://127.0.0.1:3000 in a browser.
Set a custom port with PORT=8080 node server.js.

All data lives in clinic.db (SQLite, created and seeded with demo data on first run).
Backups = copy the clinic.db file (with clinic.db-wal / clinic.db-shm if present).

## Features

- **Patient registration** — MRN, demographics, contact, allergies, medical history; search; patient profile with visit history.
- **Case notes (診間病歷)** — per-visit SOAP-style note with TCM-specific fields: chief complaint, history, four examinations (四診), tongue (舌診), pulse (脈診), pattern differentiation (辨證), treatment plan.
- **Procedures (療法項目)** — catalog of treatments (acupuncture, moxibustion, cupping, tui na, …) with pricing; added to visits with quantities.
- **Medicine prescriptions (中药处方)** — herb catalog with per-gram pricing; build formulas with per-herb gram dosages, doses (劑), preparation; per-dose and course pricing computed automatically.
- **Billing** — one-click invoice from a visit (procedures + prescriptions become line items), manual invoices, discounts, tax, paid/unpaid/void statuses, print view, CSV export.
- **Reports** — date-range stats (visits, patients, new patients, collected revenue, outstanding), monthly revenue chart, procedure revenue, pattern-differentiation distribution, most-used herbs; CSV download.

## Tests

```
node test.js
```

Runs 33 in-process API tests (no network required) against a temporary database.

## Layout

- server.js — HTTP server, JSON API, SQLite schema + demo seed
- public/ — single-page vanilla-JS frontend (index.html, app.js, styles.css)
- test.js — API smoke tests

## Notes & limits

- Single-user, no authentication. Intended for local/small-practice use on a trusted machine.
- Currency is Malaysian Ringgit (RM); amounts are plain numbers, no multi-currency.
- Deleting a patient cascades to their visits and invoices.
