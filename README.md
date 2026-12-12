# ISRC Copy

Instagram Music isn't available in Sri Lanka, but Instagram's music search still works if you type `isrc:CODE`. **ISRC Copy** finds a song's ISRC on Spotify and copies it in exactly that format with one tap.

![Desktop](docs/desktop-results.png)

## Features

- Search by song or artist, or paste a Spotify track link (`open.spotify.com/track/...`)
- Up to 5 results, each with cover art, title, artist, album, year and ISRC
- A big **Copy** button that copies `isrc:USXXX1234567`, then confirms with "Copied!" and a pop-up message
- Version labels (Single, Album, Remaster, Live, Sped up, Karaoke/cover, Explicit…) so users can try another code
- **Play a sample** of any result using Spotify's official Embed player. You hear a short preview, or the full song if you're logged in to Spotify Premium.
- A **Recently copied** list (saved on the device) and a bottom "Now copied" bar with **Copy again**
- Desktop layout with a sidebar and panels, mobile-first cards, and a header colour that changes with each top result
- Dark theme by default, a light theme when the device uses it, keyboard shortcuts (`/` or `Ctrl+K`), and reduced-motion support
- All text in one file, so Sinhala and Tamil can be added later

## Tech

- **Frontend:** plain HTML, CSS and JavaScript. No build step and no dependencies.
- **Backend:** one serverless function (Vercel or Netlify) that uses the Spotify **Client Credentials** flow. The token is cached until it expires, and responses are cached on the CDN for a day.
- **Secrets:** the Client ID and Secret only exist in server environment variables.

```
isrc-copy/
├── public/            index.html · styles.css · app.js · preview.js · i18n.js · favicon.svg
├── lib/spotify.js     server-only Spotify logic
├── api/search.js      Vercel function  → /api/search?q=
├── netlify/functions/search.mjs   Netlify function → /api/search?q=
├── test/              npm test (no network)
├── docs/              screenshots
├── dev-server.mjs     npm run dev
└── vercel.json · netlify.toml · .env.example · package.json
```

## 1. Create the Spotify app

1. Go to <https://developer.spotify.com/dashboard> and choose **Create app**.
2. Fill in a name and description. Use the redirect URI `http://127.0.0.1:3000/callback` (required by the form, but this app doesn't use it). Tick **Web API** and save.
3. Open **Settings** and copy the **Client ID** and **Client secret**.

> Spotify's 2026 rules: Development Mode apps need the app owner to have **Spotify Premium**, and new apps can get at most 10 search results per request. This app asks for 10 and shows 5.

## 2. Run locally (Node 18.17+)

```bash
copy .env.example .env     # Mac/Linux: cp .env.example .env
# open .env and paste your Client ID and Client secret
npm run dev                # → http://127.0.0.1:3000
npm test                   # optional
```

## 3. Deploy free on Vercel

1. Push to GitHub (`.env` is git-ignored).
2. On vercel.com, choose **Add New → Project** and import the repo. Keep the preset as **Other** with no build command.
3. Add the environment variables `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` and optionally `SPOTIFY_MARKET`, then click **Deploy**.

For Netlify, import the repo and add the same variables. `netlify.toml` handles the rest.

## Attribution and branding

Every result links back to the track on Spotify, and the footer credits Spotify. Add the official logo from <https://developer.spotify.com/documentation/design> as `public/spotify-logo.png` and it appears automatically.

The UI is inspired by music apps but keeps its own name and icon. Spotify's guidelines don't allow third-party apps to look like an official Spotify product.

## Add Sinhala / Tamil

Fill in `si` and `ta` in `public/i18n.js` using the same keys as `en`, then open `/?lang=si`.

## Song previews

Spotify stopped returning `preview_url` links to new apps in November 2024, so `public/preview.js` uses Spotify's official **Embed iFrame API** (`open.spotify.com/embed/iframe-api/v1`). If that script can't load, it falls back to a plain Spotify embed iframe. The Content-Security-Policy in `vercel.json` and `netlify.toml` allows `open.spotify.com` for scripts and frames only.
