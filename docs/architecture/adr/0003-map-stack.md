# 0003. Map stack: MapLibre + OSM (Protomaps) + own places DB

- Status: Accepted; amended by #76 and #137: the basemap is Geoapify's hosted vector style, not a self-hosted Protomaps planet, and city search runs on a built-in GeoNames index, not a PostGIS places table (see [Later changes](#later-changes)). Spike #2 validated the map visually and functionally, and spike #3 validated places search (2026-11-07). A real-device frame-rate check is still pending. See [`../spikes/maplibre.md`](../spikes/maplibre.md) and [`../spikes/places.md`](../spikes/places.md).
- Date: 2026-11-07

## Context
The map is the flagship feature. It needs a custom "poster" style in light and dark, crisp accessible pins, airmail routes, smooth touch interaction, low cost, no lock-in, and compliance with OSM licensing. The public OSM tile servers and the public Nominatim service are not acceptable for a commercial SaaS.

## Decision
- **Rendering:** MapLibre GL JS on the web (v6). Later on native, `@maplibre/maplibre-react-native` v11 (v10 only supports the New Architecture through interop). Bundling note: import the worker with `maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url`, then call `setWorkerUrl()` with `worker.format: 'es'`.
- **Basemap:** an OpenStreetMap basemap from **Protomaps** (a single planet PMTiles file kept in object storage). Tiles are served to clients through a **z/x/y tile endpoint** (`pmtiles serve` or Martin, deployed as a Coolify service behind the CDN) rather than client-side range reads, so each tile costs one cacheable request. The style is built with `@protomaps/basemaps` and a custom flavor from the design tokens, plus a land-shadow fill and an ink coastline. POIs, buildings and landcover are dropped for the poster look. Glyphs and sprites are self-hosted. The attribution "© OpenStreetMap contributors" is mandatory.
- **World view:** globe projection at low zoom, morphing to mercator in the region view. At world zoom a trip is shown as a single pin.
- **Overlays:** trip pins and labels (up to about 100) go in a DOM/SVG overlay projected with `map.project` (crisp, `<button>` semantics). Label collision is arithmetic and runs on `moveend`. Dense layers (library POIs, community pins) are MapLibre symbol or circle layers with clustering. The spike measured them faster than DOM, with no per-frame JS.
- **Trip-country highlight:** needs a country-polygon source (Natural Earth 10m or OSM admin level 2) in our tile service, because the basemap's land layer has no country attribute. Decide the source in M4.
- **Routes:** airmail connections are conceptual arcs. Real routing (OSRM or Valhalla) comes later.
- **Places:** our own `Place` table in PostGIS, seeded from **GeoNames**: `cities15000` plus admin1 regions and countries (CC-BY 4.0, credit "GeoNames"), refreshed monthly by a worker job.
  - **Search:** every language's names are indexed (`lower(unaccent())`, prefix btree + trigram GIN); spike #3 measured p95 7 ms.
  - **Display:** names show in the user's locale from GeoNames, with a curated **pt-BR override** table taking precedence; **country names come from CLDR** (`Intl.DisplayNames`).
  - **Addresses and fine-grained POIs:** these go through a provider-neutral `GeocodingPort`, initially backed by **Geoapify** for address search and autocomplete. Preserve the returned source attribution with stored place data and show Geoapify attribution/link where the selected plan requires it. This selects a provider for the MVP adapter; it does not claim measured search quality or complete privacy/legal review. Keep a manual pin/form path and evaluate self-hosted Photon later. See [spike #4](../spikes/geocoding.md). **Built in #75:** `GeocodingPort` with a Geoapify adapter in the API (`/v1/places/search` and `/reverse`, server key `GEOAPIFY_API_KEY`); results carry their attribution and the board shows it under the results. The attribution is not stored per stop yet.
- **Static art** (mini-maps, stamps, landing) can keep d3-geo + Natural Earth.

## Spike exit criteria (M1), results from #2
- ✅ The poster style matches the design in both themes.
- ⏳ 50 pins + routes at 60 fps on a mid-range Android phone. Not measurable headless (software WebGL). The overlay costs ≤ 5.6 ms per frame at a 4× CPU slowdown. Pending a device run.
- ❌ Time to first render under 2.5 s on 4G. Measured 3.4 s. Fixes: the z/x/y tile endpoint, a lazy-loaded board route, no bundled geodata.
- ✅ Touch targets ≥ 44 px.
- ✅ The crosshair "Pin here" flow works.
- ✅ City search under 100 ms with en/pt names. Spike #3 measured p95 7 ms, 30/30 top-1 hits in both languages and 28/30 pt-BR display names.

## Consequences
We own the tile hosting: object storage, a small tile server and a CDN. We must maintain the style, refresh the planet build periodically, and keep a country-polygon layer for highlights. The map bundle must be code-split, so pages without the map don't pay for it.

## Later changes
- #76 (2026-11-10, the starter board of #75): the basemap is **Geoapify's hosted vector style** (`https://maps.geoapify.com/v1/styles/osm-bright/style.json`, OpenStreetMap data), loaded in `apps/web/app/app/board/map-canvas.tsx` with a public browser key (`NEXT_PUBLIC_GEOAPIFY_API_KEY`) that is written into the bundle at build time and restricted to the site's domains in Geoapify's dashboard. The Protomaps planet file, the z/x/y tile endpoint on Coolify, the CDN and the self-hosted glyphs and sprites were not built: Geoapify serves tiles, glyphs and sprites, so we run no tile hosting, and the map depends on Geoapify's availability and plan. Production runs on Railway ([ADR-0034](0034-hosting-on-railway.md)). `maplibre-gl` is imported only when a map mounts, and its worker is set with `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url))` (Next.js, not the Vite `?worker&url` import).
- #88: the poster look is that style recoloured at runtime by layer id, in three map styles (Atlas, Terrain, Slate; `apps/web/app/app/board/map-styles.ts`), with the basemap's labels in the reader's language. Trip-country fills and outlines come from Natural Earth 1:110m (public domain), served by the web app as `/geo/countries-110m.json`; that settles the country-polygon source. Countries too small for that scale (Singapore, say) cannot be highlighted or clicked.
- The map is Mercator: no globe projection is set. At world zoom, pins that would overlap fold into one marker with their count instead of a single trip pin (#228, `pin-clusters.ts`). Pins are MapLibre `Marker`s (DOM buttons) with arithmetic label placement; routes are arcs in a MapLibre line layer.
- #137: there is no `Place` table in PostGIS and no monthly refresh job. City search is a built-in index of GeoNames `cities15000` that the API loads in memory (`apps/api/src/cities.ts`, data in `apps/api/src/data/cities.json`, built by `apps/api/scripts/build-cities.mjs`; `GET /v1/places/cities`). Portuguese names for popular cities come from `POPULAR_PLACES` in the domain, not from an override table. Place search falls back to this index and to those popular cities when Geoapify is not configured or not answering. PostGIS stays enabled, but no table has a spatial column yet.
- #115: the Days screen's ideas near each stop come from Geoapify's Places API through the same server key. #228: with Select and the map zoomed out, a click on a country adds it as a stop (`country:XX`).
- Static art (the onboarding's world) is drawn from the same Natural Earth file with a small Mercator projection (`apps/web/lib/projection.ts`, `apps/web/lib/world-map.ts`); d3 is not installed.
- Still open: the attribution of a geocoded place is not stored per stop, and the frame rate has not been measured on a real device.
