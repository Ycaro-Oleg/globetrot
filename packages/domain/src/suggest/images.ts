/**
 * Destination images (issue #198): one photo per suggested destination and per example trip, picked by hand from
 * Wikimedia Commons under a licence that allows commercial use on a website (CC0, public domain, CC BY, CC BY-SA;
 * never NC, ND or "editorial use only"), of nature or historic monuments and with no identifiable people. The app
 * serves its own copies (`apps/web/public/imagery/{id}-{480,960}.webp`, cropped to 3:2 and resized, so no
 * visitor's browser asks the stock site for anything); each record says where the original lives, who made it,
 * its licence, and whether the licence asks for credit. Alt text lives in the message catalogs
 * (`imagery.alt.{id}`), in both languages. See docs/product/research/suggested-plans.md.
 */

/** Licences an image here may have. Anything else (NC, ND, editorial only, unclear) stays out. */
export const IMAGE_LICENCES = [
  'CC0',
  'Public domain',
  'CC BY 2.0',
  'CC BY 3.0',
  'CC BY 4.0',
  'CC BY-SA 2.0',
  'CC BY-SA 3.0',
  'CC BY-SA 4.0',
] as const;
export type ImageLicence = (typeof IMAGE_LICENCES)[number];

/** Each copy is a 3:2 crop at these widths, in pixels; the largest one's size goes on the `<img>`. */
export const IMAGE_WIDTHS = [480, 960] as const;
export const IMAGE_ASPECT = { width: 3, height: 2 } as const;

export interface DestinationImage {
  /** The file stem under `public/imagery/` and the alt text's message key. */
  readonly id: string;
  /** What it illustrates: a suggested destination (`SUGGESTED_DESTINATIONS`) or an example trip (`EXAMPLE_TRIPS`). */
  readonly subject: 'destination' | 'example';
  readonly subjectId: string;
  /** The original's page on Wikimedia Commons. */
  readonly sourceUrl: string;
  readonly author: string;
  readonly licence: ImageLicence;
  readonly licenceUrl: string;
  /** The licence asks for the author's name next to the image (every CC BY and CC BY-SA licence does). */
  readonly creditRequired: boolean;
}

type Row = readonly [
  subject: DestinationImage['subject'],
  subjectId: string,
  file: string,
  author: string,
  licence: ImageLicence,
];

const COMMONS = 'https://commons.wikimedia.org/wiki/File:';
const LICENCE_URL: Record<ImageLicence, string> = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  'Public domain': 'https://commons.wikimedia.org/wiki/Commons:Public_domain',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};

/** Checked against the Commons API (`prop=imageinfo&iiprop=extmetadata`) on 2026-12-01. */
// prettier-ignore
const ROWS: readonly Row[] = [
  ['destination', 'japan', 'View_of_Mount_Fuji_from_Lake_Ashi.jpg', 'Quercus acuta', 'CC0'],
  ['destination', 'portugal', 'Torre_de_Belém_and_wooden_bridge_-_landscape_view_-_Lisbon_-_2026-05-14.jpg', 'Norbert Nagel', 'CC BY-SA 4.0'],
  ['destination', 'rio-de-la-plata', 'Faro_de_Colonia_del_Sacramento,_Uruguay2.JPG', 'Diego Delso', 'CC BY-SA 3.0'],
  ['destination', 'italy', 'Colosseum_of_Rome,_Italy.jpg', 'Wilfredor', 'CC0'],
  ['destination', 'chile', 'Valle_de_la_Luna,_San_Pedro_de_Atacama,_Chile,_2016-02-01,_DD_154.JPG', 'Diego Delso', 'CC BY-SA 4.0'],
  ['destination', 'mexico', 'El_Castillo,_Tulum_Ruinas,_2023.jpg', 'Erik Cleves Kristensen', 'CC BY 2.0'],
  ['destination', 'paris', 'Paris_Notre-Dame_Southeast_View_01.JPG', 'Uoaei1', 'CC BY-SA 4.0'],
  ['destination', 'new-york', 'Brooklyn_Bridge,_view_from_Brooklyn_Bridge_Park,_New_York_City,_20231002_0909_1574.jpg', 'Jakub Hałun', 'CC BY 4.0'],
  ['destination', 'sao-paulo', 'Octávio_Frias_de_Oliveira_Bridge,_2014.jpg', 'Wilfredo Rodríguez', 'CC0'],
  ['destination', 'rio-de-janeiro', 'Botafogo_Beach_Aerial_View_and_Sugarloaf_Mountain.jpg', 'Donatas Dabravolskas', 'CC BY-SA 4.0'],
  ['destination', 'gramado', 'Lago_Negro_Gramado.jpg', 'Yeuxpapilon', 'CC BY-SA 4.0'],
  ['destination', 'salvador', 'Elevador_Lacerda_-_Salvador_-_Bahia_-_foto_Carlos_Alkmin_nr_2936_hi-res.jpg', 'Carlos Alkmin', 'CC BY-SA 4.0'],
  ['destination', 'foz-do-iguacu', 'Cataratas_do_Iguaçu_(2022).jpg', 'Pribruder', 'CC0'],
  ['destination', 'maceio', 'Jangadas_na_Praia_de_Pajuçara.jpg', 'Claudiorpmsousa', 'CC BY-SA 4.0'],
  ['example', 'japan', '20181111_Itsukushima_Shrine_torii-2.jpg', 'Balon Greyjoy', 'CC0'],
  ['example', 'portugal', 'Ponte_Dom_Luis_I.jpg', 'Małgorzata Kaczor', 'CC BY 3.0'],
  ['example', 'rio-de-la-plata', 'Palacio_Legislativo_Montevideo_1.jpg', 'GameOfLight', 'CC BY-SA 3.0'],
];

export const DESTINATION_IMAGES: readonly DestinationImage[] = ROWS.map(
  ([subject, subjectId, file, author, licence]) => ({
    id: `${subject}-${subjectId}`,
    subject,
    subjectId,
    sourceUrl: COMMONS + encodeURI(file),
    author,
    licence,
    licenceUrl: LICENCE_URL[licence],
    creditRequired: licence.startsWith('CC BY'),
  }),
);

/** The image of a suggested destination or an example trip, if it has one. */
export function destinationImage(
  subject: DestinationImage['subject'],
  subjectId: string,
): DestinationImage | null {
  return (
    DESTINATION_IMAGES.find(
      (image) => image.subject === subject && image.subjectId === subjectId,
    ) ?? null
  );
}

/** The address of one of the app's own copies, at one of `IMAGE_WIDTHS`. */
export const imageSrc = (image: DestinationImage, width: (typeof IMAGE_WIDTHS)[number]) =>
  `/imagery/${image.id}-${width}.webp`;
