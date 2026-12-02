/**
 * Cities people leave from, for the landing's calculator (ADR-0043): it has no account and looks nothing up, so the
 * list is built in. Every Brazilian capital and a few big cities elsewhere, city centres to about a kilometre. The
 * onboarding searches every city instead.
 */

export interface HomeCity {
  readonly id: string;
  readonly en: string;
  readonly pt: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
}

type Row = readonly [id: string, en: string, pt: string, cc: string, lat: number, lon: number];

// prettier-ignore
const ROWS: readonly Row[] = [
  ['aracaju', 'Aracaju', 'Aracaju', 'BR', -10.9472, -37.0731],
  ['belem', 'Belém', 'Belém', 'BR', -1.4558, -48.4902],
  ['belo-horizonte', 'Belo Horizonte', 'Belo Horizonte', 'BR', -19.9167, -43.9345],
  ['boa-vista', 'Boa Vista', 'Boa Vista', 'BR', 2.8235, -60.6758],
  ['brasilia', 'Brasília', 'Brasília', 'BR', -15.7939, -47.8828],
  ['campo-grande', 'Campo Grande', 'Campo Grande', 'BR', -20.4697, -54.6201],
  ['cuiaba', 'Cuiabá', 'Cuiabá', 'BR', -15.601, -56.0974],
  ['curitiba', 'Curitiba', 'Curitiba', 'BR', -25.4284, -49.2733],
  ['florianopolis', 'Florianópolis', 'Florianópolis', 'BR', -27.5954, -48.548],
  ['fortaleza', 'Fortaleza', 'Fortaleza', 'BR', -3.7319, -38.5267],
  ['goiania', 'Goiânia', 'Goiânia', 'BR', -16.6869, -49.2648],
  ['joao-pessoa', 'João Pessoa', 'João Pessoa', 'BR', -7.1195, -34.845],
  ['macapa', 'Macapá', 'Macapá', 'BR', 0.0349, -51.0694],
  ['maceio', 'Maceió', 'Maceió', 'BR', -9.6498, -35.7089],
  ['manaus', 'Manaus', 'Manaus', 'BR', -3.119, -60.0217],
  ['natal', 'Natal', 'Natal', 'BR', -5.7945, -35.211],
  ['palmas', 'Palmas', 'Palmas', 'BR', -10.1844, -48.3336],
  ['porto-alegre', 'Porto Alegre', 'Porto Alegre', 'BR', -30.0346, -51.2177],
  ['porto-velho', 'Porto Velho', 'Porto Velho', 'BR', -8.7608, -63.8999],
  ['recife', 'Recife', 'Recife', 'BR', -8.0476, -34.877],
  ['rio-branco', 'Rio Branco', 'Rio Branco', 'BR', -9.974, -67.8076],
  ['rio-de-janeiro', 'Rio de Janeiro', 'Rio de Janeiro', 'BR', -22.9068, -43.1729],
  ['salvador', 'Salvador', 'Salvador', 'BR', -12.9777, -38.5016],
  ['sao-luis', 'São Luís', 'São Luís', 'BR', -2.5307, -44.3068],
  ['sao-paulo', 'São Paulo', 'São Paulo', 'BR', -23.5505, -46.6333],
  ['teresina', 'Teresina', 'Teresina', 'BR', -5.0892, -42.8019],
  ['vitoria', 'Vitória', 'Vitória', 'BR', -20.3155, -40.3128],
  ['amsterdam', 'Amsterdam', 'Amsterdã', 'NL', 52.3676, 4.9041],
  ['berlin', 'Berlin', 'Berlim', 'DE', 52.52, 13.405],
  ['boston', 'Boston', 'Boston', 'US', 42.3601, -71.0589],
  ['buenos-aires', 'Buenos Aires', 'Buenos Aires', 'AR', -34.6037, -58.3816],
  ['chicago', 'Chicago', 'Chicago', 'US', 41.8781, -87.6298],
  ['dublin', 'Dublin', 'Dublin', 'IE', 53.3498, -6.2603],
  ['lisbon', 'Lisbon', 'Lisboa', 'PT', 38.7223, -9.1393],
  ['london', 'London', 'Londres', 'GB', 51.5074, -0.1278],
  ['los-angeles', 'Los Angeles', 'Los Angeles', 'US', 34.0522, -118.2437],
  ['madrid', 'Madrid', 'Madri', 'ES', 40.4168, -3.7038],
  ['mexico-city', 'Mexico City', 'Cidade do México', 'MX', 19.4326, -99.1332],
  ['miami', 'Miami', 'Miami', 'US', 25.7617, -80.1918],
  ['new-york', 'New York', 'Nova York', 'US', 40.7128, -74.006],
  ['paris', 'Paris', 'Paris', 'FR', 48.8566, 2.3522],
  ['porto', 'Porto', 'Porto', 'PT', 41.1579, -8.6291],
  ['san-francisco', 'San Francisco', 'São Francisco', 'US', 37.7749, -122.4194],
  ['sydney', 'Sydney', 'Sydney', 'AU', -33.8688, 151.2093],
  ['toronto', 'Toronto', 'Toronto', 'CA', 43.6532, -79.3832],
];

export const HOME_CITIES: readonly HomeCity[] = ROWS.map(
  ([id, en, pt, countryCode, latitude, longitude]) => ({
    id,
    en,
    pt,
    countryCode,
    latitude,
    longitude,
  }),
);

export const homeCity = (id: unknown): HomeCity | null =>
  HOME_CITIES.find((city) => city.id === id) ?? null;
