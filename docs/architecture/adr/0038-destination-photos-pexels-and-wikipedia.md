# 0038. Destination photos from Pexels and Wikipedia

- Status: Accepted (the owner chose "Pexels + Wikipedia" on 2026-11-30)
- Date: 2026-11-30

## Context
The owner wants the trip to feel alive: real photos of the destination, so people look at it and think "I have to make this trip". The trip's document had no image at all. Competing planners open on a cover photo of the country, a strip of photos to explore and recommended places with a picture each. Photos must be free to use. Every free photo API still asks for a small credit, and stock sites cannot tell which photo shows a given palace.

## Decision
- **Pexels** (`PhotoSearchPort`, `apps/api/src/photos.ts`) for stock photos of a destination: the trip's cover and an "Explore {country}" gallery from "{country} landscape" for the country with the most nights, and one photo per stop (the city with its country). Free, with a server key (`PEXELS_API_KEY`); without it the stock parts are left out. Pexels asks for a visible link to Pexels and, where possible, the photographer's name: the gallery links to Pexels and every photo names its photographer.
- **Wikipedia** (`NotablePlacesPort`) for notable places near each stop. It uses the English edition's search around the stop (`nearcoord`), ranked by incoming links, keeping articles that:
  - are described as a sight (a castle, a lake, a museum…) and not as a station, school, company or event;
  - have a free photo (`pilicense=free`) that is not a logo, map or drawing.

  The search covers 10 km, then widens once to 40 km. A small town with fewer than three sights takes everything found there. A city takes only the scenic nature around it (mountains, lakes, national parks).

  Each place is classed as nature, a historic monument or another sight. Titles come in Portuguese when the person reads Portuguese. Each photo's author and licence come from Commons and are shown with it ("Photo credits" under the places for the small ones).

  No key. The API names itself with `WIKIMEDIA_USER_AGENT`, as Wikimedia asks. It keeps two requests in flight at most and pauses for as long as a 429 answer asks.
- **One query per trip** (`tripPhotos`, `GET /v1/trips/{id}/photos`): cover, gallery, and per stop a photo and up to 6 places, without places already on the plan. Without stock photos, the cover and each stop's photo are the most beautiful place: scenic nature first, then a historic monument, then any sight. Within that, a wide, big photo wins, then the more notable place. The cover is picked among all the stops in the main country. Rate limit 20 a minute per person.
- **The gallery without stock photos** ("Explore {country}"): the trip's most beautiful places, in wide photos: scenic nature first, then historic monuments, taking turns between the stops. It needs at least 3; the cover's place is never one of them. Each card names the place (its article), its stop and its photo's author and licence, with a plus to add it to the places to see. Those places then leave the stops' "Recommended places", so nothing shows twice.
- **The cover's layout:** a banner across the whole column, flush with the top, with the trip's name on a card in front of it, as travel magazines open a story. Without any photo, the brand's halftone world fills the banner.
- **Hotlinked, never stored:** the page loads photos from Pexels and Wikimedia. The API keeps each answer in memory for a day, so a trip opened again costs no call to the providers.
- **Streamed:** the trip's page shows at once and each photo part arrives when the call answers; a missing provider only leaves its part out.
- Adding a recommended place puts it in the places to see ("No day" of its stop, an hour), the same as the Days ideas.

## Alternatives considered
- **Unsplash:** the most beautiful travel photos, but its API asks for "Photo by … on Unsplash" on every photo and allows 50 calls an hour until Unsplash reviews the app.
- **Pexels only:** one credit, but recommended places would get generic photos found by name instead of the place itself.
- **Google Places photos:** the place itself, but paid per call, with stricter terms on caching and display.
- **Copying photos into our storage:** independent from the providers, but storage and bandwidth to pay for and against Pexels' and Wikimedia's own hotlinking practice.

## Consequences
- Pexels paused new API keys (its help center, checked 2026-11-30, gives no date), so the app runs on Wikipedia alone for now; a Pexels key, once issued, turns the stock photos on with no code change.
- The trip's page depends on two outside services for its photos; both may be slow or down, and the page shows without them.
- Pexels allows 200 calls an hour and 20 000 a month for free (more on request). One new trip costs up to 7 calls, then nothing for a day.
- Wikipedia's notability and beauty guesses (incoming links, the short description) can miss a sight or keep a dull one; the list is only suggestions.
- Wikimedia limits requests per client; a busy hour may leave a new trip without recommended places until its pause ends, and an unnamed client (no `WIKIMEDIA_USER_AGENT`) is limited sooner.
- Photos the providers remove stop showing until the day-old answer is refreshed.

## Later changes

- 2026-12-12. #331 identifies the app and its site to Wikimedia. #334 adds mobile stop photos. #341 keeps the cover and stop thumbnails with the itinerary and puts the Explore gallery below the days.
- 2026-12-22. The trip's trailer uses the same stop photos, and its public link too: `GET /v1/shared/{slug}/photos` answers one per stop for the first six stops, without a session, limited to 30 a minute per link. They are still hotlinked, so a visitor who opens the trailer loads them from Wikimedia or Pexels.
