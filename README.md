# Margin

A quiet Instagram app: messages, requests, and the profiles of people you follow. No feed. No Reels.

Margin is an installable PWA. It has a Vite + React front end and an Express API on one Node process.

## What it does

- **Messages:** read conversations, send text, and attach JPEG photos. Shows unread counts.
- **Requests:** read, accept, or decline message requests and follow requests.
- **People:** search the accounts you follow, open a profile, and browse all regular posts with older-post paging. Reels are filtered out.
- **No feed:** there is no home feed, Explore page, or Reels player.
- **PWA:** web manifest, icons, service worker, and install button where the browser allows it.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Click **Explore the demo** to use sample data without an Instagram account.

Production build:

```bash
npm run build
npm start
```

Set `PORT` to change the port (default `3000`). Set `DATA_DIR` to change where state is stored (default `./.data`).

## Deploy on Render

This repository includes a [Render Blueprint](render.yaml). It creates one Node web service with a 1 GB disk mounted at `/var/data`.

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and select this repository. Or open:
   `https://render.com/deploy?repo=https://github.com/GM1339/margin`
3. Confirm the `starter` plan. Render disks need a paid instance type.
4. After the first deploy, open the service URL and sign in. The demo works right away. Live sign-in needs your Instagram username and password.

Render sets `PORT` for you. The Blueprint sets `DATA_DIR=/var/data` and generates `APP_SECRET`.

## Live Instagram access

Live mode uses the unofficial `instagram-private-api` package. Meta does not officially support this API. Instagram may ask for a security code, rate-limit requests, or change access at any time. The app shows this warning at sign-in and in Settings.

Margin keeps one Instagram session on the server. It is encrypted at rest. Treat the deployed URL as your personal app: anyone with your browser session can read your messages. Sign out when you step away from a shared device.

## Data

- `.data/secret.key`: local signing and encryption key, made on first run (not needed when `APP_SECRET` is set).
- `.data/instagram-session.enc`: encrypted Instagram session.
- `.data/demo-state.json`: demo conversations and requests. Reset by choosing the demo again.

All three are ignored by Git. Never commit them.

## Checks

```bash
npm run typecheck
npm run build
```
