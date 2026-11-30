import { describe, expect, it, vi } from 'vitest';
import {
  createPexelsPhotos,
  createWikipediaPlaces,
  pickNotablePages,
  plainCredit,
  sightKind,
  toNotablePlace,
  toPexelsPhoto,
} from './photos';

const pexelsPhoto = {
  id: 2014422,
  width: 6000,
  height: 4000,
  url: 'https://www.pexels.com/photo/yurts-near-a-lake-2014422/',
  photographer: 'Jane Doe',
  photographer_url: 'https://www.pexels.com/@jane',
  avg_color: '#7A8B6C',
  src: { original: 'https://images.pexels.com/photos/2014422/pexels-photo-2014422.jpeg' },
  alt: 'Yurts near a mountain lake',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Pexels photos', () => {
  it('turns a Pexels photo into sized links with its photographer and page', () => {
    expect(toPexelsPhoto(pexelsPhoto)).toEqual({
      url: 'https://images.pexels.com/photos/2014422/pexels-photo-2014422.jpeg?auto=compress&cs=tinysrgb&w=1920',
      thumbUrl:
        'https://images.pexels.com/photos/2014422/pexels-photo-2014422.jpeg?auto=compress&cs=tinysrgb&w=640',
      width: 6000,
      height: 4000,
      alt: 'Yurts near a mountain lake',
      color: '#7A8B6C',
      credit: 'Jane Doe',
      source: 'pexels',
      pageUrl: 'https://www.pexels.com/photo/yurts-near-a-lake-2014422/',
      license: null,
    });
    expect(
      toPexelsPhoto({ ...pexelsPhoto, src: { original: 'https://evil.example/x.jpg' } }),
    ).toBeNull();
    expect(toPexelsPhoto({ ...pexelsPhoto, width: 0 })).toBeNull();
  });

  it('searches once per query and language, with the key in a header, and says when it cannot', async () => {
    const fetcher = vi.fn(async () => json({ photos: [pexelsPhoto, { broken: true }] }));
    const pexels = createPexelsPhotos('secret-key', fetcher as unknown as typeof fetch);
    expect(await pexels.search('Kyrgyzstan', { language: 'pt-BR', limit: 1 })).toHaveLength(1);
    expect(await pexels.search('kyrgyzstan', { language: 'pt-BR', limit: 5 })).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('query')).toBe('Kyrgyzstan');
    expect(url.searchParams.get('locale')).toBe('pt-BR');
    expect(url.searchParams.get('orientation')).toBe('landscape');
    expect(url.toString()).not.toContain('secret-key');
    expect(init.headers).toEqual({ Authorization: 'secret-key' });

    expect(
      await createPexelsPhotos(null).search('Kyrgyzstan', { language: 'en', limit: 1 }),
    ).toBeNull();
    const down = createPexelsPhotos('k', (async () => json({}, 500)) as unknown as typeof fetch);
    expect(await down.search('Peru', { language: 'en', limit: 1 })).toBeNull();
  });
});

const file = (title: string) => title.replace(/ /g, '_');
const page = (title: string, index: number, extra: Record<string, unknown> = {}) => ({
  title,
  index,
  description: 'Palace in Sintra, Portugal',
  pageimage: `${file(title)}.jpg`,
  thumbnail: {
    source: `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${file(title)}.jpg/500px-${file(title)}.jpg?utm_source=en.wikipedia.org&utm_campaign=api`,
    width: 500,
    height: 333,
  },
  original: {
    source: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${file(title)}.jpg?utm_source=en.wikipedia.org`,
    width: 4000,
    height: 2667,
  },
  coordinates: [{ lat: 38.7876, lon: -9.3906 }],
  ...extra,
});

describe('Wikipedia places', () => {
  it('keeps the places to visit, the most linked-to first', () => {
    const picked = pickNotablePages([
      page('Castle of the Moors', 4, { description: 'Hilltop medieval castle in Portugal' }),
      page('Pena Palace', 2),
      page('Sintra', 1, { description: 'Town in Lisbon District, Portugal' }),
      page('Sintra railway station', 3, { description: 'Railway station in Portugal' }),
      page('Sintra Air Base', 5, { description: 'Air base of the Portuguese Air Force' }),
      page('National Museum', 6, { pageimage: 'Museum_logo.jpg', description: 'Art museum' }),
      page('Coat of arms', 7, { pageimage: 'Coat_of_arms.png' }),
      page('No photo', 8, { thumbnail: undefined }),
      page('Bishkek university', 9, { description: 'University in Bishkek, near Victory Square' }),
    ]);
    expect(picked.map((item) => item.title)).toEqual(['Pena Palace', 'Castle of the Moors']);
  });

  it('names a place in Portuguese when asked, with its photo’s credit and a cover-sized copy', () => {
    const place = toNotablePlace(
      page('Pena Palace (Sintra)', 1, {
        langlinks: [{ lang: 'pt', title: 'Palácio Nacional da Pena' }],
      }),
      { artist: 'Jane', license: 'CC BY-SA 4.0' },
      'pt-BR',
    );
    expect(place).toMatchObject({
      name: 'Palácio Nacional da Pena',
      url: 'https://pt.wikipedia.org/wiki/Pal%C3%A1cio_Nacional_da_Pena',
      latitude: 38.7876,
      photo: {
        url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Pena_Palace_(Sintra).jpg/1280px-Pena_Palace_(Sintra).jpg?utm_source=en.wikipedia.org&utm_campaign=api',
        credit: 'Jane',
        license: 'CC BY-SA 4.0',
        source: 'wikimedia',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Pena_Palace_(Sintra).jpg',
      },
    });
    // In English: the article's own title, without the disambiguation, and its English article.
    expect(toNotablePlace(page('Pena Palace (Sintra)', 1), undefined, 'en')).toMatchObject({
      name: 'Pena Palace',
      url: 'https://en.wikipedia.org/wiki/Pena_Palace_(Sintra)',
    });
    expect(
      toNotablePlace(
        page('Elsewhere', 1, { thumbnail: { source: 'https://evil.example/a.jpg' } }),
        undefined,
        'en',
      ),
    ).toBeNull();
    // A name given twice (in two languages) reads once; no name is no credit.
    expect(plainCredit('<b>Ana Lima</b> <i>Ana Lima</i>')).toBe('Ana Lima');
    expect(plainCredit('<span>Unknown author</span> <span>Unknown author</span>')).toBeNull();
    expect(plainCredit('<a href="//commons.wikimedia.org/wiki/User:Jane">Jane &amp; Co</a>')).toBe(
      'Jane & Co',
    );
  });

  it('tells nature from historic monuments and other sights', () => {
    expect(sightKind('Lake in Kyrgyzstan')).toBe('nature');
    expect(sightKind('National park in Issyk-Kul Region, Kyrgyzstan')).toBe('nature');
    expect(sightKind('Mountain range in Portugal')).toBe('nature');
    expect(sightKind('Hilltop medieval castle in Portugal')).toBe('monument');
    expect(sightKind('Minaret in Kyrgyzstan')).toBe('monument');
    expect(sightKind('History museum in Bishkek')).toBe('other');
    expect(sightKind('Town square in Lisbon, Portugal')).toBe('other');
    expect(sightKind(undefined)).toBe('other');
  });

  it('adds the nature around a city to its own sights', async () => {
    const asked: string[] = [];
    const fetcher = vi.fn(async (url: URL) => {
      const search = url.searchParams.get('gsrsearch');
      if (!search) return json({ query: { pages: [] } });
      asked.push(search);
      return json({
        query: {
          pages: search.startsWith('nearcoord:10km')
            ? [
                page('Ala-Too Square', 1, { description: 'Square in Bishkek, Kyrgyzstan' }),
                page('Historical Museum', 2, { description: 'History museum in Bishkek' }),
                page('Osh Bazaar', 3, { description: 'Bazaar in Bishkek' }),
              ]
            : [
                page('Ala-Too Square', 1, { description: 'Square in Bishkek, Kyrgyzstan' }),
                page('Burana Tower', 2, { description: 'Minaret in Kyrgyzstan' }),
                page('Ala Archa National Park', 3, { description: 'National park in Kyrgyzstan' }),
              ],
        },
      });
    });
    const wiki = createWikipediaPlaces('test-agent/1.0', fetcher as unknown as typeof fetch);
    const near = await wiki.near(
      { latitude: 42.87, longitude: 74.6 },
      { language: 'en', limit: 12 },
    );
    // The city's own sights first, then only the nature from around (not the far minaret).
    expect(near?.map((place) => [place.name, place.kind])).toEqual([
      ['Ala-Too Square', 'other'],
      ['Historical Museum', 'other'],
      ['Osh Bazaar', 'other'],
      ['Ala Archa National Park', 'nature'],
    ]);
    expect(asked).toEqual(['nearcoord:10km,42.87,74.6', 'nearcoord:40km,42.87,74.6']);
  });

  it('stops asking while Wikipedia says to wait, and keeps two requests in flight at most', async () => {
    let time = 1_000_000;
    let inFlight = 0;
    let most = 0;
    let busy = false;
    const fetcher = vi.fn(async () => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return busy
        ? new Response('slow down', { status: 429, headers: { 'retry-after': '30' } })
        : json({ query: { pages: [] } });
    });
    const wiki = createWikipediaPlaces(
      'test-agent/1.0',
      fetcher as unknown as typeof fetch,
      () => time,
    );
    // Five stops at once: never more than two requests out together.
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        wiki.near({ latitude: n, longitude: n }, { language: 'en', limit: 3 }),
      ),
    );
    expect(most).toBe(2);

    busy = true;
    expect(await wiki.near({ latitude: 9, longitude: 9 }, { language: 'en', limit: 3 })).toBeNull();
    const asked = fetcher.mock.calls.length;
    // Within the 30 s it asked for: no call at all.
    time += 10_000;
    expect(await wiki.near({ latitude: 8, longitude: 8 }, { language: 'en', limit: 3 })).toBeNull();
    expect(fetcher.mock.calls.length).toBe(asked);
    // After it: asking again.
    busy = false;
    time += 25_000;
    expect(await wiki.near({ latitude: 7, longitude: 7 }, { language: 'en', limit: 3 })).toEqual(
      [],
    );
    expect(fetcher.mock.calls.length).toBeGreaterThan(asked);
  });

  it('widens the search once around a small town, then answers from memory', async () => {
    const asked: string[] = [];
    const fetcher = vi.fn(async (url: URL) => {
      const search = url.searchParams.get('gsrsearch');
      if (search) {
        asked.push(search);
        // Nothing within 10 km; the lake and the rocks within 40.
        return json({
          query: {
            pages: search.startsWith('nearcoord:10km')
              ? []
              : [
                  page('Ala-Kul', 2, { description: 'Lake in Kyrgyzstan' }),
                  page('Jeti-Oguz Rocks', 1, { description: 'Rock formation in Kyrgyzstan' }),
                ],
          },
        });
      }
      return json({
        query: {
          pages: [
            {
              title: 'File:Jeti-Oguz Rocks.jpg',
              imageinfo: [
                {
                  extmetadata: {
                    Artist: { value: '<span>Jane</span>' },
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                  },
                },
              ],
            },
          ],
        },
      });
    });
    const wiki = createWikipediaPlaces('test-agent/1.0', fetcher as unknown as typeof fetch);
    const near = await wiki.near(
      { latitude: 42.49, longitude: 78.39 },
      { language: 'en', limit: 3 },
    );
    expect(near?.map((place) => place.name)).toEqual(['Jeti-Oguz Rocks', 'Ala-Kul']);
    expect(near?.[0]?.photo).toMatchObject({ credit: 'Jane', license: 'CC BY-SA 4.0' });
    expect(near?.[1]?.photo.credit).toBeNull();
    expect(asked).toEqual(['nearcoord:10km,42.49,78.39', 'nearcoord:40km,42.49,78.39']);
    await wiki.near({ latitude: 42.491, longitude: 78.392 }, { language: 'en', limit: 3 });
    expect(fetcher).toHaveBeenCalledTimes(3);
    const [url, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('gsrsort')).toBe('incoming_links_desc');
    expect(init.headers).toEqual({ 'User-Agent': 'test-agent/1.0' });

    const down = createWikipediaPlaces('a', (async () => json({}, 503)) as unknown as typeof fetch);
    expect(await down.near({ latitude: 0, longitude: 0 }, { language: 'en', limit: 3 })).toBeNull();
  });
});
