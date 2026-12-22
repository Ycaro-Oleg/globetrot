import { describe, expect, it } from 'vitest';
import { directionsUrl } from './index';

describe('directionsUrl', () => {
  it('searches the place in its city, or alone when the city is not known', () => {
    expect(directionsUrl('Torre de Belém', 'Lisboa')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Torre%20de%20Bel%C3%A9m%2C%20Lisboa',
    );
    expect(directionsUrl('Café & Cia', null)).toMatch(/query=Caf%C3%A9%20%26%20Cia$/);
  });
});
