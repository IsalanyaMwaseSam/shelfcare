# Deploying ShelfCare Live on Render + Cloudflare R2

ShelfCare is pre-configured to deploy as a single Node.js web service on **Render** (serving both the React PWA frontend and `/api/*` backend) with **Cloudflare R2** handling:
1. Fast CDN storage for uploaded pharmacy logos and media (`logos/...`).
2. Automatic SQLite database backup & restore (`backups/shelfcare-latest.db`), so your data safely persists across Render restarts and redeploys even on Render's free tier.

---

## Step 1 — Set up Cloudflare R2

1. In your Cloudflare Dashboard, open **R2 Object Storage** -> **Create bucket** (e.g. `shelfcare-storage`).
2. Enable a **Public Development URL** (or connect a custom domain) under **Bucket -> Settings -> Public Access**, and copy the public URL (e.g. `https://pub-xxxxxxxx.r2.dev`).
3. Go to **R2 -> Manage R2 API Tokens -> Create API token** with **Object Read & Write** permission on your bucket.
4. Copy these 5 values:
   - `R2_ACCOUNT_ID` (your Cloudflare Account ID)
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME` (e.g. `shelfcare-storage`)
   - `R2_PUBLIC_URL` (e.g. `https://pub-xxxxxxxx.r2.dev`)

---

## Step 2 — Deploy to Render

1. Push this repository to GitHub (or GitLab).
2. In Render Dashboard, click **New + -> Blueprint** and select this repository (Render automatically reads `render.yaml`), OR create a **Web Service** manually with:
   - **Runtime**: Node (Node 24 via `NODE_VERSION=24`)
   - **Build Command**: `npm install && npm run install:all && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Add these Environment Variables in Render:

| Variable | Example / Value |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24` |
| `JWT_SECRET` | Random 48+ character string (Render auto-generates via Blueprint) |
| `CORS_ORIGIN` | `*` |
| `DB_PATH` | `./data/shelfcare.db` (or `/var/data/shelfcare.db` if using a Render Persistent Disk) |
| `R2_ACCOUNT_ID` | Your Cloudflare Account ID |
| `R2_ACCESS_KEY_ID` | Your R2 Access Key ID |
| `R2_SECRET_ACCESS_KEY` | Your R2 Secret Access Key |
| `R2_BUCKET_NAME` | `shelfcare-storage` |
| `R2_PUBLIC_URL` | `https://pub-xxxxxxxx.r2.dev` |

4. Deploy and check `https://your-service.onrender.com/api/health` — it should return `"status": "ok", "r2Storage": true`.

---

## Step 3 — Connect Your Mobile APK & iPhone/iPad to the Live Render Server

Once Render gives you your live URL (e.g. `https://shelfcare.onrender.com`):

- **Already installed APK on your phone?** Open ShelfCare -> **Branding & Setup -> Offline & Sync -> Cloud Sync Server URL**, paste `https://shelfcare.onrender.com`, tap **Save URL**, sign in online once, and all offline sales/stock will sync to Render + R2 automatically.
- **Want an APK pre-pointed to your live Render URL?** Create `client/.env.production`:
  ```env
  VITE_API_URL=https://shelfcare.onrender.com
  ```
  Then run:
  ```bash
  npm run mobile:sync
  ```
  And rebuild the APK inside `client/android` (`.\gradlew.bat assembleDebug` or signed release in Android Studio).
- **iPhone / iPad (iOS)**: Open `https://shelfcare.onrender.com` in Safari -> **Share -> Add to Home Screen** for the full offline-capable app with camera barcode scanning.
