import { describe, expect, it } from 'vitest';
import { readPipAnswer } from './answer';

describe("reading Pip's answer", () => {
  it('reads a whole answer', () => {
    const answer = readPipAnswer(
      '{"summary":"Two ideas","changes":[{"kind":"addPlace","stopId":"s1","name":"A","minutes":60,"reason":"r"}]}',
    );
    expect(answer).toEqual({
      summary: 'Two ideas',
      changes: [{ kind: 'addPlace', stopId: 's1', name: 'A', minutes: 60, reason: 'r' }],
      complete: true,
    });
  });

  it('keeps the summary and the whole changes of an answer cut off mid-change', () => {
    const cut =
      '{"summary":"Neve em julho \\"de verdade\\"","changes":[' +
      '{"kind":"addStop","name":"Pucón","countryCode":"CL","latitude":-39.3,"longitude":-71.9,"nights":3,"afterStopId":"s1","reason":"Vulcão {e} lagos"},' +
      '{"kind":"addPlace","stopId":"s1","name":"Mercado Central","minutes":90,"reason":"Comida típica"},' +
      '{"kind":"add';
    const answer = readPipAnswer(cut);
    expect(answer.complete).toBe(false);
    expect(answer.summary).toBe('Neve em julho "de verdade"');
    expect(answer.changes.map((change) => (change as { kind: string }).kind)).toEqual([
      'addStop',
      'addPlace',
    ]);
  });

  it('finds nothing in text that is not an answer', () => {
    expect(readPipAnswer('sorry')).toEqual({ summary: '', changes: [], complete: false });
    expect(readPipAnswer('{"summary":"cut')).toEqual({ summary: '', changes: [], complete: false });
  });
});
