# WanderSite

WanderSite is an Express, EJS, MongoDB and Cloudinary-based stay-discovery app.

## Run locally

1. Use Node.js 22 or newer.
2. Install dependencies with `npm ci`.
3. Create a `.env` file with the variables below.
4. Start the server with `npm start`.

Required environment variables:

- `ATLASTDB_URL` — MongoDB connection string.
- `SECRET` — a long, random session secret.
- `CLOUD_NAME` — Cloudinary cloud name.
- `CLOUD_API_KEY` — Cloudinary API key.
- `CLOUD_API_SECRET` — Cloudinary API secret.

## Health endpoints

- `GET /health` — lightweight liveness check for Render and uptime monitors.
- `GET /ready` — readiness check; returns HTTP 503 while MongoDB is disconnected.
- `GET /listings/map-data` — public, limited listing data for the map.

The map uses Leaflet and OpenStreetMap tiles and does not require a paid map API key. Existing common destinations use city-level coordinates. New or edited locations can be geocoded through the OpenStreetMap Nominatim service; lookups are throttled and failures do not prevent a listing from being saved.

## Render

Set the Render web service health check path to `/ready`, use `npm install` or `npm ci` as the build command, and `npm start` as the start command. Render injects the listening port through `PORT`. Use `/ready` for Render's health check because it only returns HTTP 200 after application initialization and MongoDB connectivity are ready; keep `/health` as the lightweight liveness endpoint for warm-up pings.

A Render Free web service is not an always-on production service: it can spin down after 15 minutes without inbound traffic and can be restarted for platform maintenance. WanderSite now opens a lightweight same-origin Socket.IO connection on normal pages and exchanges a small heartbeat every 4 minutes while a browser has the site open. Render counts incoming WebSocket messages as activity, so this helps keep an active browsing session warm and reconnects after network interruptions. It cannot keep the service awake when nobody has WanderSite open, and mobile browsers may suspend background tabs. The GitHub Actions workflow in `.github/workflows/keep-alive.yml` remains a separate best-effort warm-up attempt every 5 minutes; scheduled runs can be delayed or skipped. The reliable always-on option is a paid instance; no paid service or external monitoring subscription is required by this repository.

## Security and abuse protection

- Helmet applies standard HTTP security headers. Content Security Policy is intentionally deferred because the current pages load scripts, styles, fonts and map tiles from multiple external providers.
- Sign-in and sign-up POST requests are limited to 8 attempts per IP per 15 minutes; listing writes to 8 and review submissions to 5 in the same window. Listing browse requests are capped at 180 per IP per 15 minutes.
- Listing photos must be JPG, PNG or WebP and are capped at 8 MB per upload. Request bodies and listing/review fields also have server-side size limits.
- Rate limits use the process memory store. They are a useful abuse barrier for the current single-instance deployment, not a distributed rate-limit system.

## Trip planning and sharing

- Create private trip plans with a destination and optional dates; owners can edit these details later.
- Add stays from your saved hotels to a dated itinerary, with personal notes.
- Reorder itinerary stops using drag-and-drop or accessible move controls; owners and collaborators can save the route order.
- View numbered, approximate city-area pins for itinerary stops on an OpenStreetMap-powered map; the map does not generate directions or travel times.
- Invite collaborators with a private, revocable invite link. Accepted collaborators can add and remove itinerary stays.
- Enable a separate read-only public link when you want to share an itinerary without granting edit access.
- Trip plans and membership are stored in the existing MongoDB database; no additional service or paid API is needed.

## Global hotel collection

WanderSite includes an editorial discovery catalog of 576 named hotel properties across destinations worldwide. The first 100 entries follow the 2026 edition of The 50 Best Hotels; the broader collection is a WanderSite editorial selection and is not an independently ranked list.

Ranking sources:
- Official 2026 ranking, places 1–50: https://www.the50.com/stories/News/the-50-best-hotels-2026-the-list-revealed.html
- Official 2026 extended ranking, places 51–100: https://www.the50.com/stories/News/the-50-best-hotels-2026-the-51-100-list.html

The catalog is stored in `data/curated-hotels.json`. To seed a database safely, set `ATLASTDB_URL` and run:

```bash
node scripts/seed-hotels.js
```

The seeder upserts curated properties by stable hotel slug, refreshing catalogue-owned fields while preserving member-created listings, user accounts and reviews. Curated hotel profiles do not invent ratings or live prices. Hotel rates, facilities and availability must be confirmed directly with each property.

Catalog images are general editorial destination imagery, not verified photographs of each named hotel. Hotel profile links open an external search for current property information. WanderSite does not currently provide live booking checkout or reservation inventory.

### Catalog browsing
Search, country, and stay-style filters are reflected in the URL and can be removed individually. Filtered views prioritize matching properties, and links to further pages keep the current search and order. Sorting works without JavaScript. The unfiltered first page still includes destinations, standout hotels, recently viewed stays and the public map.

The same-origin discover hero uses an optimized editorial image from https://images.unsplash.com/photo-1542314831-068cd1dbfeeb; it is illustrative, not a property photograph. No catalog data, account settings, or trip data were changed.

### Mobile discovery
The results page can separate editorial hotels and host listings. Its share button creates a URL containing only the search criteria, and visitors can pin up to six reusable searches in their current browser without an account. The search action is visible on short phone screens; phone result and hotel-profile navigation have larger tap targets and an explicit return to the catalogue. These workflows do not write to MongoDB.

## Twelve responsiveness and reliability passes
This release keeps the existing listing records, editorial content, trip data, and Render service unchanged.

| Pass | Observed issue and change | Verification |
| --- | --- | --- |
| 1 | Discovery counted the same full collection twice; reused the primary count. | Mocked query trace counts exactly one count operation and shows the original total. |
| 2 | Every filter request reloaded the same country option set; added a one-minute single-flight cache and invalidation on host writes. | Concurrent reads deduplicate; expiry, invalidation and transient rejection all pass. |
| 3 | Tile/featured and recent queries collected unused document fields; narrow projections now fetch only fields those views use. | Catalog view and recently viewed fixtures render the same display fields. |
| 4 | Comparison read full database objects; project only shown specs and rating data. | Compare template and production read-only display remain supported without changing selections or ratings. |
| 5 | Map assets were globally blocking; map resources now load only on applicable routes, and Leaflet waits until the map is near the viewport. | Discovery above the fold has no Leaflet/map API request; filtered views emit neither map nor recent bundle. |
| 6 | Map dependency or request failures left users waiting or unable to retry; bounded loads and exposed a retry without disabling the catalog. | A fixture without newer AbortSignal helpers and a deliberately failed CDN request shows “Map unavailable”; retry loads real Leaflet CSS/JS and renders one location. |
| 7 | Recent-stay requests could race a history clear; cancel superseded fetches, clear the old DOM, and restore search focus. | Browser renders synthetic history and clearing it empties device storage and focuses search. |
| 8 | Broken remote images could leave a broken icon; added local illustrated fallback and async image decoding. | Recent fixture returns a broken image URL and Chromium verifies the decoded replacement. |
| 9 | Background tabs kept browser socket work active; pause on hide/offline and reconnect on return. | Synthetic client records disconnect/reconnect on visibility changes. No scheduling or host changes. |
| 10 | Layout assets could not be reused predictably and start/reconnect responses looked cacheable; short static ETag policy and non-cacheable readiness/retry response. | Local real-server responses validate liveness 200, readiness 503, Retry-After 5, 300-second asset cache and a conditional 304. |
| 11 | Top focus target and 320px controls were easy to miss; added skip link, thumb-sized navigation and sort controls, scroll/focus offsets, and reduced-motion handling. | Keyboard skip plus real 320×568 and 390×844 taps open nav, refine search, and show results without side overflow. |
| 12 | Public headline behavior, route size and map coordination needed a reproducible last gate; documented exact automated/synthetic and read-only release checks. | Locked dependency npm checks plus the Chromium acceptance below; smoke test uses only public GET routes. |

Run `npm ci && npm test` for source tests. To reproduce browser fixtures, point `CATALOG_FIXTURES` at an existing temporary directory, run `node scripts/check-catalog.js`, and provide the pinned Bootstrap 5.3.8 CSS/JS as `bootstrap.css`/`bootstrap.js` and Leaflet 1.9.4 CSS/JS as `leaflet.css`/`leaflet.js` in that directory. With Python Playwright and Chromium, run `python3 scripts/browser-responsiveness.py`. Set `WANDER_PUBLIC_URL` for a read-only run against the existing public Render service; this mode performs only public browsing and does not log in or modify listings, trips, reviews, or saved stays.
