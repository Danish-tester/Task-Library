# The Library — Private Beta Deployment Guide (Fly.io)

This guide walks you through hosting **The Library** outside AI Studio as an installable PWA for 5–10 private testers with invite codes, daily quotas, and restart-safe usage counters.

## What is protected
- **Gemini API key** lives only in a Fly.io server secret (`GEMINI_API_KEY`), never in browser code, `dist/`, GitHub, or logs.
- **Invite codes** are stored as salted SHA-256 hashes inside `/data/access-store.json` on a persistent Fly.io volume.
- **Sessions** are stored in an `HttpOnly`, `Secure` cookie and expire automatically (default: 7 days).
- **Rate limits & daily caps** survive restarts and default to:
  - Per tester: **5 messages/min**, **30 messages/day** (text) and **3/min**, **10/day** (voice)
  - Global daily cap: **200 text** and **60 voice** requests/day across all testers
- **Origin protection & output caps** restrict `/api/*` requests to your app's own domain and cap reply length.
- **Offline PWA**: tasks, shelves, timetable, and focus timer keep working offline; Saturn shows a resting message and `/api/*` replies are never cached by the service worker.
- **Problem reports**: open a pre-filled email to `jkjamalkh192@gmail.com` with app version and device info only (no personal tasks or messages).

---

## Step 1: Install Fly CLI and sign in
```bash
# macOS / Linux
curl -L https://fly.io/install.sh | sh
fly auth login
```
*(Windows PowerShell: `pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"`)*

## Step 2: Create the app and persistent volume
Pick a unique app name (for example `the-library-danish`). Update `app = "..."` at the top of `fly.toml`, then run:

```bash
fly apps create the-library-danish
fly volumes create library_data --region sin --size 1 --app the-library-danish
```
*(Choose a region closest to your testers: `sin` = Singapore, `bom` = Mumbai, `lhr` = London, `iad` = Virginia.)*

## Step 3: Set your server secrets
Replace `<your-gemini-key>` and the app URL with your real values:

```bash
fly secrets set \
  GEMINI_API_KEY="<your-gemini-key>" \
  ALLOWED_ORIGINS="https://the-library-danish.fly.dev" \
  --app the-library-danish
```
*(Never commit `.env` or paste your key into `fly.toml`.)*

## Step 4: Deploy
```bash
fly deploy --app the-library-danish
```
Once deployed, your one-click installable PWA link is:
`https://the-library-danish.fly.dev`

## Step 5: Create invite codes for your testers
Create one unique code per tester so you can track usage and revoke individual access later:

```bash
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs create \"Aarav\""
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs create \"Meera\""
```
Copy each printed code immediately — it is shown **only once**.

### Manage codes and check usage
```bash
# List all codes and whether they are active or revoked
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs list"

# Check today's text and voice counts (per tester and global)
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs usage"

# Revoke a tester's code AND immediately invalidate their active sessions
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs revoke \"Aarav\""

# Reset today's counters manually if needed
fly ssh console --app the-library-danish -C "node dist-server/manage-access.mjs reset-today"
```

## Step 6: Adjust limits or update the app
- Edit the `[env]` values in `fly.toml` (for example `LIMIT_PER_DAY_TEXT = "40"` or `LIMIT_GLOBAL_DAY_TEXT = "300"`).
- Run `fly deploy --app the-library-danish`.
- Existing testers will see a calm **"Update available"** banner in the app without losing any saved shelves, tasks, or notes.

## Step 7: Roll back to a previous release
```bash
fly releases --app the-library-danish
fly releases --image --app the-library-danish
fly deploy --image <previous-image-ref> --app the-library-danish
```

## How testers install it
- **Android (Chrome / Edge):** Open the link → tap **Install** on the banner or inside **Profile**.
- **iPhone / iPad (Safari):** Open the link → tap **Share** → **Add to Home Screen** → **Add**.
- **Desktop (Chrome / Edge):** Click the **Install** button in Profile or the address bar install icon.

## Notes on costs
- A single `shared-cpu-1x` (`512mb`) machine with `auto_stop_machines = "stop"` and a `1 GB` volume typically stays within Fly.io's low-cost/free trial allowance for a 5–10 person beta. Check current pricing on Fly.io before keeping it running long term.
- Keep your Gemini API key's billing/quota limits configured in Google AI Studio so you never exceed your intended usage.
