/**
 * The city each country's estimate is measured to on "Where can I go?" (ADR-0028): its capital or its main way in for
 * visitors, about a kilometre from the centre (GeoNames, CC BY 4.0). Countries with a suggested destination use that
 * instead; Uruguay is here for trips too short to reach it from Buenos Aires.
 */
// prettier-ignore
export const GATEWAYS: Readonly<Record<string, readonly [latitude: number, longitude: number]>> = {
  AD: [42.51, 1.52], // Andorra la Vella
  AL: [41.33, 19.82], // Tirana
  AM: [40.18, 44.51], // Yerevan
  AO: [-8.84, 13.23], // Luanda
  AT: [48.21, 16.37], // Vienna
  AU: [-33.87, 151.21], // Sydney
  BA: [43.85, 18.36], // Sarajevo
  BB: [13.11, -59.62], // Bridgetown
  BD: [23.71, 90.41], // Dhaka
  BE: [50.85, 4.35], // Brussels
  BG: [42.70, 23.32], // Sofia
  BM: [32.30, -64.78], // Hamilton
  BO: [-16.50, -68.15], // La Paz
  BS: [25.06, -77.34], // Nassau
  BZ: [17.50, -88.20], // Belize City
  CA: [43.65, -79.38], // Toronto
  CH: [47.37, 8.55], // Zürich
  CN: [39.91, 116.40], // Beijing
  CO: [4.61, -74.08], // Bogotá
  CR: [9.93, -84.08], // San José
  CU: [23.13, -82.38], // Havana
  CV: [14.93, -23.51], // Praia
  CY: [35.17, 33.35], // Nicosia
  CZ: [50.09, 14.42], // Prague
  DE: [52.52, 13.41], // Berlin
  DK: [55.68, 12.57], // Copenhagen
  DO: [18.47, -69.89], // Santo Domingo
  DZ: [36.73, 3.09], // Algiers
  EC: [-0.23, -78.53], // Quito
  EE: [59.44, 24.75], // Tallinn
  EG: [30.06, 31.25], // Cairo
  ES: [40.42, -3.70], // Madrid
  FI: [60.17, 24.93], // Helsinki
  FO: [62.01, -6.77], // Tórshavn
  GB: [51.51, -0.13], // London
  GE: [41.69, 44.83], // Tbilisi
  GH: [5.56, -0.20], // Accra
  GL: [64.18, -51.72], // Nuuk
  GR: [37.98, 23.73], // Athens
  HK: [22.28, 114.17], // Hong Kong
  HR: [45.81, 15.98], // Zagreb
  HU: [47.50, 19.04], // Budapest
  ID: [-8.65, 115.22], // Denpasar
  IE: [53.33, -6.25], // Dublin
  IN: [28.65, 77.23], // New Delhi
  IS: [64.14, -21.89], // Reykjavík
  JM: [18.00, -76.79], // Kingston
  KG: [42.87, 74.59], // Bishkek
  KH: [11.56, 104.92], // Phnom Penh
  KR: [37.57, 126.98], // Seoul
  KY: [19.29, -81.37], // George Town
  KZ: [43.25, 76.91], // Almaty
  LA: [17.97, 102.60], // Vientiane
  LI: [47.14, 9.52], // Vaduz
  LK: [6.93, 79.85], // Colombo
  LT: [54.69, 25.28], // Vilnius
  LU: [49.61, 6.13], // Luxembourg
  LV: [56.95, 24.11], // Riga
  MA: [31.63, -8.00], // Marrakesh
  MC: [43.74, 7.42], // Monaco
  MD: [47.01, 28.86], // Chisinau
  ME: [42.44, 19.26], // Podgorica
  MG: [-18.91, 47.54], // Antananarivo
  MK: [42.00, 21.43], // Skopje
  MN: [47.91, 106.88], // Ulaanbaatar
  MO: [22.20, 113.55], // Macau
  MT: [35.90, 14.52], // Valletta
  MV: [4.17, 73.51], // Malé
  MY: [3.14, 101.69], // Kuala Lumpur
  MZ: [-25.97, 32.58], // Maputo
  NA: [-22.56, 17.08], // Windhoek
  NL: [52.37, 4.89], // Amsterdam
  NO: [59.91, 10.75], // Oslo
  NP: [27.70, 85.32], // Kathmandu
  NZ: [-36.85, 174.76], // Auckland
  PA: [8.99, -79.52], // Panama City
  PE: [-12.04, -77.03], // Lima
  PH: [14.60, 120.98], // Manila
  PL: [52.23, 21.01], // Warsaw
  PR: [18.47, -66.11], // San Juan
  PY: [-25.29, -57.65], // Asunción
  RO: [44.43, 26.11], // Bucharest
  RS: [44.80, 20.46], // Belgrade
  SC: [-4.62, 55.45], // Victoria
  SE: [59.33, 18.07], // Stockholm
  SG: [1.29, 103.85], // Singapore
  SI: [46.05, 14.51], // Ljubljana
  SK: [48.15, 17.11], // Bratislava
  SM: [43.94, 12.45], // San Marino
  SN: [14.69, -17.44], // Dakar
  SV: [13.69, -89.19], // San Salvador
  TH: [13.75, 100.50], // Bangkok
  TN: [36.82, 10.17], // Tunis
  TR: [41.01, 28.95], // Istanbul
  TT: [10.67, -61.52], // Port of Spain
  TW: [25.05, 121.53], // Taipei
  TZ: [-6.82, 39.27], // Dar es Salaam
  UY: [-34.90, -56.19], // Montevideo
  UZ: [41.27, 69.22], // Tashkent
  VN: [21.02, 105.84], // Hanoi
  ZA: [-26.20, 28.04], // Johannesburg
  ZM: [-15.41, 28.29], // Lusaka
  ZW: [-17.83, 31.05], // Harare
};

/**
 * Countries Globetrot has typical costs for but never suggests: a low price is no reason to send a beginner where
 * governments say not to go. They are the ones at "do not travel" or "reconsider travel" in the US advisories, except
 * Colombia, a usual trip from Brazil whose warning is about some regions. Someone who picks one of them for their own
 * trip still gets its estimate. The source and the review date are in docs/product/research/suggested-plans.md
 * ("Countries never suggested").
 */
export const NEVER_SUGGESTED: ReadonlySet<string> = new Set([
  // Do not travel.
  ...['BY', 'LB', 'MM', 'RU', 'UA', 'UG'],
  // Reconsider travel.
  ...[
    'AE',
    'AZ',
    'BH',
    'ET',
    'GT',
    'HN',
    'IL',
    'JO',
    'KE',
    'KW',
    'NG',
    'NI',
    'OM',
    'PK',
    'QA',
    'SA',
    'VE',
  ],
  // The Vatican is a visit from Rome, not a trip.
  'VA',
]);
