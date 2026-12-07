# Destination photos (Pexels and Wikipedia)

The trip's page shows a cover, an "Explore" gallery, a photo per stop and recommended places with photos ([ADR-0038](../architecture/adr/0038-destination-photos-pexels-and-wikipedia.md)). Two providers feed it, both free.

## Pexels: stock photos (needs a key)

> **Paused:** Pexels stopped issuing new API keys (its [help center](https://help.pexels.com/hc/en-us/articles/900004904026-How-do-I-get-an-API-key), checked 2026-11-30, gives no date). Until then the trip runs on Wikipedia alone: the cover, the stops' photos, the "Explore" gallery (the trip's most beautiful places) and the recommended places. The steps below apply once keys are issued again.

1. Create a free account at [pexels.com](https://www.pexels.com/join/) and open [pexels.com/api](https://www.pexels.com/api/).
2. Ask for an API key: name the app ("Globetrot"), describe it in one line ("trip planner showing destination photos") and give the site's address.
3. Put the key in the API's settings as `PEXELS_API_KEY`: locally in the root `.env` (git-ignored), in production as a Railway secret. Never in a commit, an issue or a chat.
4. Restart the API. The trip's page shows the cover and the gallery from the next visit.

Limits: 200 requests an hour and 20 000 a month for free; Pexels raises them on request. The API keeps each answer for a day, so one new trip costs at most 7 requests.

Terms followed by the page: the "Explore" gallery links to Pexels ("Photos from Pexels") and each photo names its photographer, linking to the photo's page.

## Wikipedia: recommended places (no key)

Nothing to set up. Wikimedia asks every API client for a name and a way to reach its owner, and refuses scripted requests from cloud hosts without them, so the default `WIKIMEDIA_USER_AGENT` names Globetrot and its site; set it only to name another domain or add an email. Until v0.7.9 the default had no contact, and production showed no photo at all (Wikipedia refused every call from Railway while the same calls worked locally); a refusal now shows in the API's log as `photos: Wikipedia answered <status>`.

The API keeps at most two requests to Wikipedia in flight and, when Wikipedia answers "too many requests" (429), sends none until the wait it asks for is over; meanwhile the trip's page shows without recommended places. Answers are kept for a day, so a trip opened again costs nothing.

Each recommended place's photo is credited with its author and licence (CC BY-SA and the like) under "Photo credits" on the trip's page.

## Curated destination images (no request at all)

The suggested destinations and the example trips use a fixed set of photos picked from Wikimedia Commons by hand (#198), not this integration: the app serves its own resized copies from `apps/web/public/imagery/`, so neither the API nor the visitor's browser asks Wikimedia for anything, and `WIKIPEDIA_PLACES=off` does not affect them. The list, licences and credits are in [suggested-plans](../product/research/suggested-plans.md#images).

## Without a key or offline

- No Pexels key: the cover, the stops' photos and the "Explore" gallery (the trip's most beautiful places, three or more) come from Wikipedia's places.
- Wikipedia not answering: no recommended places.
- Neither: the page looks as it did before photos.
