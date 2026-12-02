import {
  homeCity,
  suggestedDestination,
  type HomeCity,
  type SuggestedDestination,
} from '@globetrot/domain';

export interface CostRoute {
  readonly slug: string;
  readonly from: HomeCity;
  readonly to: SuggestedDestination;
}

/**
 * The routes with a page of their own ("Quanto custa viajar de Fortaleza para São Paulo"): a short list of what people
 * search for, not every pair of cities, so no page is filler.
 */
const ROUTES: readonly (readonly [from: string, to: string])[] = [
  ...[
    'fortaleza',
    'recife',
    'salvador',
    'natal',
    'belem',
    'manaus',
    'sao-luis',
    'teresina',
    'brasilia',
    'belo-horizonte',
    'porto-alegre',
    'rio-de-janeiro',
  ].map((from) => [from, 'sao-paulo'] as const),
  ...['rio-de-la-plata', 'chile', 'portugal', 'italy', 'paris', 'new-york', 'mexico', 'japan'].map(
    (to) => ['sao-paulo', to] as const,
  ),
  ['fortaleza', 'portugal'],
  ['fortaleza', 'rio-de-la-plata'],
];

export const COST_ROUTES: readonly CostRoute[] = ROUTES.map(([fromId, toId]) => {
  const from = homeCity(fromId)!;
  const to = suggestedDestination(toId)!;
  return { slug: `${from.id}-${to.slugPt}`, from, to };
});

export const costRoute = (slug: string) => COST_ROUTES.find((route) => route.slug === slug) ?? null;
export const costRoutePath = (route: CostRoute) => `/quanto-custa/${route.slug}`;

/** Portuguese puts an article before some places: "para o Japão", "do Rio de Janeiro". */
const TO: Readonly<Record<string, string>> = {
  japan: 'o Japão',
  italy: 'a Itália',
  chile: 'o Chile',
  mexico: 'o México',
  'rio-de-la-plata': 'a Argentina e o Uruguai',
};
export const toName = ({ to }: CostRoute) => TO[to.id] ?? to.namePt;
export const fromName = ({ from }: CostRoute) =>
  from.id === 'rio-de-janeiro' ? 'do Rio de Janeiro' : `de ${from.pt}`;
