# Yaoundé Explorer

A tourism guide to Yaoundé, Cameroon — hotels, restaurants, supermarkets,
attractions, markets and more, with one-tap Google Maps directions.

- Light/dark theme toggle (remembers your choice, defaults to system)
- No emojis — all icons are inline SVG
- Browse, search, filter, map, trip planner, reviews

## Run locally

```bash
node server.js
# open http://localhost:3000
```

## Deploy for free on Vercel

1. Push this folder to a GitHub repository.
2. Go to https://vercel.com/new and click **Import** on that repository.
   - Framework preset: **Other** (auto-detected)
   - No build command needed
3. Click **Deploy**. Vercel serves `index.html` + `data/*.json` as static
   files and runs the `api/*.js` files as serverless functions.

> Note: Vercel's free tier is stateless — the demo accounts, favorites
> sync and reviews live in the function's temporary storage (`/tmp`) and
> reset when the serverless function cold-starts. Browsing, the map, the
> trip planner and local favorites work fully; sign-in is a demo backend.
