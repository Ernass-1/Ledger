# Ledger

A small, local-first personal finance tracker.

## Features
- Record income and expenses with dates, categories and notes.
- Review your net balance, income and expenses.
- Search and filter transaction history.
- Export and import a JSON backup, or import CSV / Excel balance history (date, card balance, cash balance).
- Install as a home-screen app on supported phones.
- Data is stored in this browser's local storage; no account or server is required.

## Development
```sh
npm install
npm run dev
npm run build
```

## GitHub Pages
The included GitHub Actions workflow builds and deploys on pushes to `main`.
In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

Your transactions remain on the device and browser where you enter them. Export a backup before clearing browser data or changing devices.
