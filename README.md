# ShelfCare

Offline-first pharmacy counter, inventory, expense, and profit management platform built for **Web, Android (APK), and iPhone / iPad (iOS & PWA)**.

## What is included

- **Counter & Sales (POS)**: Fast item search, camera barcode scanning, USB/Bluetooth barcode scanner support, flexible payment methods, discount and change calculation, and branded printable receipts.
- **Stock & Expiry Monitoring**: Live stock levels, low-stock reorder badges, 60-day expiry tracking, batch numbers, supplier restocking (with optional automatic expense entry), and full stock movement history.
- **Expenses**: Categorized shop expenses (Restocking, Rent, Utilities, Staff Wages, Supplies, etc.) with CSV export.
- **Profit & Loss Reports**: Monthly, Quarterly, and Yearly profit breakdowns (Revenue, Cost of Goods Sold, Gross Profit, Operating Expenses, Net Profit & Margin %), top-selling medicines, CSV export, and print-ready statements.
- **Business Branding & Owner Controls**: Custom pharmacy logo, name, tagline, contact/license details, brand color accent, currency & tax settings, receipt footer, staff accounts, and local JSON backup.
- **Super Admin Console**: Multi-pharmacy directory, onboard new pharmacies, suspend/activate accounts, reset passwords, and inspect offline-to-cloud sync logs and audit history.
- **Offline-First & Seamless Sync**: Every read and write runs against local IndexedDB (`Dexie.js`) so the counter keeps working with zero mobile data. Changes automatically push and pull with the Node.js + SQLite server when reconnected.

## Running locally

```bash
# 1. Install dependencies (already done if freshly scaffolded)
npm run install:all

# 2. Start both the API server (port 4000) and Web App (port 5173)
npm run dev
```

Open **http://localhost:5173** in your browser.

### Pre-seeded test accounts

You can register your own pharmacy directly from the **Register pharmacy** tab, or test immediately with the seeded accounts:

| Portal | Email | Password |
| :--- | :--- | :--- |
| **Ntinda Care Pharmacy (Uganda)** | `sarah@ntindapharmacy.ug` | `Pharmacy@2026` |
| **Super Admin Console** | `admin@shelfcare.app` | `Admin@ShelfCare2026` |

## Production build (single server)

```bash
npm run build
npm start
```

This builds the client PWA into `client/dist` and serves both the web application and `/api/*` from the Node.js server on port `4000` (configurable in `server/.env`).

## Android APK & iOS / Apple installation

See [MOBILE_BUILD.md](./MOBILE_BUILD.md) for:
1. Instant offline installation on **iPhone, iPad, Mac, Android, and Windows** via PWA (no app store fee required).
2. Packaging a native **Android `.apk`** and **iOS Xcode project** using the included Capacitor setup.
