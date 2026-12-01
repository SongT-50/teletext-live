# Product: Teletext Live

Teletext Live resurrects 1980s broadcast teletext (Ceefax/Oracle style) as a live public-data board for the web. The experience is calm and information-dense: no ads, no tracking, no infinite scroll, no backend, no API keys. A single screen of data under a few KB works on slow connections and old devices.

## Core experience

The user sees a 40-column × 24-row character grid styled with the eight-colour teletext palette. Three-digit page numbers navigate between pages. A live clock ticks in the header. Fastext colour keys on the bottom row provide quick links. A HOLD key freezes sub-page rotation. A REVEAL key uncovers concealed text.

## Pages shipped

| Page | Content |
|------|---------|
| 100  | Index |
| 101  | About / how to use |
| 200  | World weather — ~10 cities (Open-Meteo, keyless) |
| 300  | Earthquakes last 24 h, M 4.5+ (USGS GeoJSON), sub-pages |
| 400  | Currency rates vs USD and EUR (Frankfurter API / ECB data) |
| 500  | ISS current position on a block-graphics world map |
| 900  | Meta — the page's own source definition rendered on-screen |

## Non-negotiable rules

- Every page is exactly **40 columns × 24 rows**. No exceptions.
- Every data page displays its data source URL and the fetch timestamp.
- Every data page has a clear in-grid error state; a blank page is never acceptable.
- The last good payload is cached in `localStorage` so the page degrades gracefully offline.

## Audience

Anyone who wants a glanceable live dashboard without consenting to a tracking ecosystem. Also: retro enthusiasts, hackathon judges, developers who want to publish a new page from an open dataset.

## Hackathon category

Kiroween 2026 — **Resurrection**: bring a dead technology back to life to solve a modern problem.
