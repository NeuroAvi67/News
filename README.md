# ORBIT INTELLIGENCE

ORBIT INTELLIGENCE is a static, browser-only universal news discovery and company research workspace. It is designed as a premium intelligence terminal: deep navy surfaces, dense information cards, SVG coverage charts, responsive navigation, and explicit source provenance.

The application does **not** include a backend, API keys, accounts, a build step, or paid services. It retrieves public metadata in the browser and links to original publishers instead of reproducing full articles.

## Run locally

From this directory:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`. Any static HTTP server works. Opening `index.html` through a server is recommended because browser CORS behavior for third-party feeds differs from `file://`.

## GitHub Pages

The repository uses relative paths and plain HTML, CSS, and JavaScript. It can be deployed directly from a GitHub Pages branch without a build command:

1. Push this repository to GitHub.
2. In the repository settings, choose **Pages → Deploy from a branch**.
3. Select the branch and root `/ (root)` folder, then save.
4. Open the generated `https://<user>.github.io/<repository>/` URL and test a search.

No environment variables or server-side dependencies are required. GitHub Pages deployment itself is an external deployment step and is not claimed as tested by the local test suite.

## Product flows

- **Universal search:** dynamically queries for any company, person, industry, technology, product, scientific subject, event, or economic topic. It is not limited to a fixed company list.
- **Query syntax:** use quotes for exact phrases (`"quantum computing"`), multiple keywords, and exclusions (`tesla -nvidia`, `exclude:"foo bar"`).
- **Company mode:** select **Company** in the global search header or open Company research. It adds configured official company feeds and SEC EDGAR lookups while retaining third-party results separately.
- **Discovery:** latest/relevance sorting, pagination, duplicate URL removal, bookmarks, sharing, source filters, and possible coverage-cluster comparison.
- **Filters:** last hour, 24 hours, 7 days, 30 days, custom dates, country, publisher, language, industry, category, and company/topic. Filters combine and can be reset.
- **Company research:** ten source-limited sections covering overview, latest news, official announcements, products/services, leadership, financial developments, competitors, industry, technology, and a retrieved-coverage timeline.
- **Dashboard and trends:** daily article-volume, publisher, and category charts plus local headline-frequency analysis. Charts explicitly describe news coverage, not business performance.
- **Personal library:** search history, saved searches, saved companies, favorite topics, custom watchlists, bookmarks, saved dashboard views, filters, theme, and refresh preferences in LocalStorage.
- **Source transparency:** original publisher and URL, publication timestamp when supplied, retrieval timestamp, source type, official/independent classification, retrieval errors, and verification labels.

## Architecture

```text
index.html                  Application shell and script order
assets/                     Static brand asset
css/styles.css              Responsive terminal design system
js/utils.js                 Escaping, safe URLs, dates, dedupe, labels
js/config.js                Provider and feed catalog
js/storage.js               LocalStorage and retrieval cache
js/rss-parser.js            DOMParser RSS/Atom adapter
js/search-engine.js         Query parser, GDELT query builder, local matching
js/filters.js               Composable filter engine
js/providers.js             GDELT, RSS, company newsroom, SEC adapters
js/aggregator.js            Promise.allSettled aggregation and cache fallback
js/company-intelligence.js  Source-limited company section analysis
js/trends.js                Local entity/topic frequency analysis
js/charts.js                SVG coverage visualizations
js/ui-components.js         Sanitized cards, icons, badges, empty states
js/app.js                   Routes, views, interactions, refresh, personalization
data/sources.json           Human-readable provider metadata (not article data)
data/snapshot.json          Real captured headlines for the labeled offline dashboard fallback
```

Each provider is an independent adapter. Aggregation uses `Promise.allSettled`, so a CORS error, malformed feed, HTTP error, or rate-limit response does not discard successful providers. Successful responses are cached; stale cached provider records can be reused and are labeled when a refresh fails.

## Public sources and browser limitations

- **GDELT DOC 2.0** is queried dynamically with `ArtList` and JSON output. GDELT is rate-limited and can return HTTP errors or non-JSON error pages. ORBIT checks the response and reports the failure instead of substituting headlines. Requests are throttled and cached.
- **RSS/Atom feeds** are parsed locally with `DOMParser`. Feeds cover technology, business, international news, Indian news, and startups/technology publishers.
- **Official company feeds** are configured for selected companies (Apple, Google, Microsoft, and NVIDIA). This is not a closed search list: any query still goes to GDELT and the general RSS adapters. If no verified official feed is configured, the official section says so.
- **SEC EDGAR** resolves a company through the public ticker catalog and retrieves recent filing metadata in company mode. Filing records are labeled official; no financial figures are inferred.
- Some publishers do not send CORS headers. ORBIT attempts direct browser requests by default. The optional public AllOrigins CORS relay fallback is **disabled by default** (`ALLOW_PUBLIC_RELAY: false`) to preserve the direct-only/no-backend deployment. It can be enabled only explicitly in `js/config.js`; if enabled, the retrieval route is labeled `relay`/`public CORS relay` and the external service is disclosed. Feed and relay availability are never guaranteed.
- Polling is a refresh mechanism, not instantaneous live reporting. The default is every 10 minutes, configurable from 5–15 minutes, and automatic refresh pauses when the tab is hidden. Manual refresh is always available.
- `data/snapshot.json` contains real publisher headlines captured during the build session. It is used only when global retrieval returns no articles, and the dashboard labels it **Offline source snapshot · not live** with its capture timestamp. It is not example news, is never used for query-specific or company empty states, and is replaced by successful live retrieval.

## Privacy, safety, and copyright

- External headlines, summaries, publisher names, tags, and URLs are escaped before being inserted into the UI. Untrusted feed HTML is converted to plain text and summaries are capped; full article bodies are never rendered.
- Only HTTP(S) article and image URLs are accepted. External links use `noopener noreferrer`; images are lazy-loaded and hidden if unavailable.
- Bookmarks and preferences stay in this browser. Clearing the retrieval cache does not delete the personal library.
- Headlines and short source-provided excerpts link to the original publisher. ORBIT does not reproduce entire copyrighted articles.
- Independent reports are labeled as reported developments, not independently verified facts. Allegation-like language and analysis/opinion receive explicit review labels. Official means a configured official feed or SEC record, not a judgment about every claim in that record.
- Trend extraction is heuristic. Increased coverage can reflect events, syndication, or indexing changes; it does not establish success, importance, or truth.

## Local verification performed

The implementation was checked with:

- `node --check` across every JavaScript file.
- ESLint `no-undef` across the browser modules.
- A jsdom smoke test executing the complete script sequence.
- Dashboard retrieval, universal search, pagination, filters, sorting, bookmarks, company switching, all ten company sections, trends, sources, watchlists, and article modal flows.
- RSS and Atom parsing, malformed XML handling, duplicate grouping, safe URL rendering, and stale-cache reuse after a simulated provider failure.
- Provider-failure isolation, the labeled offline snapshot fallback, and recovery to live retrieval after a successful response.

External GDELT/RSS/SEC availability and CORS remain dependent on the viewer's browser and the providers' current policies. The local static server and GitHub Pages deployment should be checked in the target browser before relying on a particular source.

## Manual release checklist

- [ ] Search a company, a topic, an exact phrase, and an exclusion query.
- [ ] Open company research and inspect official versus third-party sections.
- [ ] Confirm malformed/unavailable providers show errors while other cards remain.
- [ ] Apply multiple filters, custom dates, sorting, and reset.
- [ ] Open original article links and compare a coverage cluster.
- [ ] Bookmark, share, create a watchlist, save a search, and reload the page.
- [ ] Test mobile navigation and a narrow viewport.
- [ ] Deploy to GitHub Pages and repeat the search and feed checks on the deployed origin.
