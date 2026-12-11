# MediStock dataset

Simulated demo data only. No real patients, facilities stock, or prices.

## Files

- `medistock-dataset.json` — the full dataset: 6 facilities, 15 medicines,
  81 stock rows (each with 30-day consumption history and batches).
- `medistock-dataset.csv` — the same 81 stock rows as a spreadsheet-friendly
  table: facility, medicine, stock, average daily consumption, days of cover,
  and batches (`batchId:qty:expiryDays`).

## Source of truth

The app itself reads `src/data/inventory.js`. These files are a plain,
human-readable export of that exact file, generated from it (deterministic
seed `20261207`), so the numbers here and the numbers the app shows always
agree. If the inventory changes, regenerate these files from
`src/data/inventory.js` — do not edit them by hand.

## What is in it

- **6 facilities** in Karnataka: A District Hospital Chikkamagaluru,
  B CHC Kadur, C PHC Tarikere, D CHC Sringeri, E PHC Koppa,
  F District Hospital Hassan.
- **15 medicines**: 12 real essential medicines plus the brief's demo trio,
  Medicine X, Y and Z.
- **81 stock rows, 156 batches.** Batch quantities always sum to the row's
  stock. Every row carries a 30-day consumption history whose mean is the
  row's exact average daily consumption.
- **Worked example, exact:** Facility A Medicine X = 5 units at 1.25/day,
  so it runs out in 4.0 days (CRITICAL). Facility B has 100, Facility C 20.
  Transfer TRF-004 proposes 21 units of Medicine X from Facility B to
  Facility A.

## How the app uses it

Days of cover = stock / average daily consumption. Risk bands: CRITICAL ≤ 5
days, HIGH ≤ 10, MEDIUM ≤ 20, LOW otherwise. Expiry risk covers batches
expiring within 30 days of the simulated date, 7 Dec 2026.
