import type { UsdRange } from './catalog';

/**
 * Typical daily costs by country, for a city outside the suggested destinations (ADR-0043). Five cost levels, one
 * person, whole US dollars a day. Wider and less precise than a researched city, and shown as such. The sources and
 * what is approximate are in docs/product/research/suggested-plans.md ("Country cost levels").
 */

export interface DailyTypicals {
  readonly hostel: UsdRange;
  /** A whole apartment for one person. */
  readonly apartment: UsdRange;
  readonly hotel: UsdRange;
  /** Cooking some meals, market food and set lunches. */
  readonly foodBudget: UsdRange;
  /** Eating out at simple and mid-range restaurants. */
  readonly foodComfort: UsdRange;
  readonly publicTransport: UsdRange;
  readonly rides: UsdRange;
  /** Rental with basic insurance and fuel. */
  readonly car: UsdRange;
  /** About one paid sight a day. */
  readonly sights: UsdRange;
}

const LEVELS = {
  1: {
    hostel: [6, 15],
    apartment: [18, 40],
    hotel: [25, 55],
    foodBudget: [8, 16],
    foodComfort: [15, 32],
    publicTransport: [1, 4],
    rides: [6, 15],
    car: [28, 50],
    sights: [3, 12],
  },
  2: {
    hostel: [14, 32],
    apartment: [35, 68],
    hotel: [45, 95],
    foodBudget: [12, 24],
    foodComfort: [25, 48],
    publicTransport: [3, 7],
    rides: [9, 22],
    car: [26, 52],
    sights: [4, 14],
  },
  3: {
    hostel: [20, 42],
    apartment: [55, 110],
    hotel: [80, 160],
    foodBudget: [18, 35],
    foodComfort: [35, 70],
    publicTransport: [4, 9],
    rides: [14, 32],
    car: [40, 75],
    sights: [7, 22],
  },
  4: {
    hostel: [35, 65],
    apartment: [90, 170],
    hotel: [120, 250],
    foodBudget: [27, 48],
    foodComfort: [50, 100],
    publicTransport: [6, 12],
    rides: [22, 50],
    car: [55, 100],
    sights: [10, 32],
  },
  5: {
    hostel: [45, 85],
    apartment: [120, 220],
    hotel: [160, 300],
    foodBudget: [38, 65],
    foodComfort: [70, 130],
    publicTransport: [9, 18],
    rides: [30, 65],
    car: [70, 120],
    sights: [12, 40],
  },
} as const satisfies Record<number, DailyTypicals>;

export type CostLevel = keyof typeof LEVELS;

const COUNTRIES: Readonly<Record<CostLevel, string>> = {
  1: 'BD BO DZ EG ET GH GT HN ID IN KE KH KG LA LK MG MM NG NI NP PK PY TN TZ UG UZ VN ZM',
  2: 'AL AM AZ BA BG BR BY CN CO DO EC GE JO KZ LB MA MD ME MK MN MX MY MZ NA PE PH RO RS RU SN SV TH TR UA VE ZA ZW AO CV',
  3: 'AR BB BH BZ CL CR CU CY CZ EE ES GR HR HU JM JP KR LT LV MT OM PA PL PT SA SI SK TT TW UY',
  4: 'AD AE AT AU BE BS CA DE FI FR GB HK IE IL IT KW LU MC MO MV NL NZ PR QA SC SE SG SM US VA',
  5: 'BM CH DK FO GL IS KY LI NO',
};

const LEVEL_OF = new Map<string, CostLevel>(
  ([1, 2, 3, 4, 5] as const).flatMap((level) =>
    COUNTRIES[level].split(' ').map((code) => [code, level] as const),
  ),
);

/** Every country with a cost level. */
export const COSTED_COUNTRIES: readonly string[] = [...LEVEL_OF.keys()].sort();

/** The country's cost level, or null when Globetrot has no figure for it. */
export function costLevelOf(countryCode: string | null | undefined): CostLevel | null {
  return (countryCode && LEVEL_OF.get(countryCode.toUpperCase())) || null;
}

export const typicalsOfLevel = (level: CostLevel): DailyTypicals => LEVELS[level];
