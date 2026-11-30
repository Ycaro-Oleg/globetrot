# 0038. Destination photos from Pexels and Wikipedia

- Status: Accepted (the owner chose "Pexels + Wikipedia" on 2026-11-30)
- Date: 2026-11-30

## Context
The owner wants the trip to feel alive: real photos of the destination, so people look at it and think "I have to make this trip". The trip's document had no image at all. Competing planners open on a cover photo of the country, a strip of photos to explore and recommended places with a picture each. Photos must be free to use. Every free photo API still asks for a small credit, and stock sites cannot tell which photo shows a given palace.

## Decision
- **Pexels** (`PhotoSearchPort`, `apps/api/src/photos.ts`) for stock photos of a destination: the trip's cover and an "Explore {country}" gallery for the country with the most nights, and one photo per stop (the city with its country). Free, with a server key (`PEXELS_API_KEY`); without it the stock parts are left out. Pexels asks for a visible link to Pexels and, where possible, the photographer's name: the gallery links to Pexels and every photo names its photographer.
- **Wikipedia** (`NotablePlacesPort`) for notable places near each stop: the English edition's geosearch within 10 km, keeping articles with a free photo (`pilicense=free`, not a drawing), at least 2.5 kB long and not a town, road, station, company or event by their short description, longest first; Portuguese titles when the person reads Portuguese. Each photo's author and licence come from Commons and are shown with it ("Photo credits" under the places for the small ones). No key; the API names itself with `WIKIMEDIA_USER_AGENT`, as Wikimedia asks.
- **One query per trip** (`tripPhotos`, `GET /v1/trips/{id}/photos`): cover, gallery, and per stop a photo and up to 6 places, without places already on the plan. Encyclopedia photos stand in when there are no stock ones (the cover becomes the main stop's most notable place). Rate limit 20 a minute per person.
- **Hotlinked, never stored:** the page loads photos from Pexels and Wikimedia. The API keeps each answer in memory for a day, so a trip opened again costs no call to the providers.
- **Streamed:** the trip's page shows at once and each photo part arrives when the call answers; a missing provider only leaves its part out.
- Adding a recommended place puts it in the places to see ("No day" of its stop, an hour), the same as the Days ideas.

## Alternatives considered
- **Unsplash:** the most beautiful travel photos, but its API asks for "Photo by … on Unsplash" on every photo and allows 50 calls an hour until Unsplash reviews the app.
- **Pexels only:** one credit, but recommended places would get generic photos found by name instead of the place itself.
- **Google Places photos:** the place itself, but paid per call, with stricter terms on caching and display.
- **Copying photos into our storage:** independent from the providers, but storage and bandwidth to pay for and against Pexels' and Wikimedia's own hotlinking practice.

## Consequences
- The trip's page depends on two outside services for its photos; both may be slow or down, and the page shows without them.
- Pexels allows 200 calls an hour and 20 000 a month for free (more on request). One new trip costs up to 7 calls, then nothing for a day.
- Wikipedia's notability guess (article length, description) can miss a sight or keep a dull one; the list is only suggestions.
- Photos the providers remove stop showing until the day-old answer is refreshed.
