import { describe, expect, it } from 'vitest';
import {
  CONNECTION_KINDS,
  DRAWN_CONNECTION_KINDS,
  connectionKey,
  joinsRoute,
  sequenceConnections,
} from './connections';

describe('connections between pins', () => {
  it('stores only the kinds a person draws: the sequence is the route', () => {
    expect(CONNECTION_KINDS).toEqual(['sequence', 'alternate', 'custom']);
    expect(DRAWN_CONNECTION_KINDS).toEqual(['alternate', 'custom']);
  });

  it('derives the sequence from the stops in order, each leg with its own way of travel', () => {
    const stops = [
      { id: 'lisbon', legMode: 'train' as const },
      { id: 'porto', legMode: null },
      { id: 'madrid', legMode: 'flight' as const },
    ];
    expect(sequenceConnections(stops)).toEqual([
      { kind: 'sequence', fromStopId: 'lisbon', toStopId: 'porto', mode: 'train', label: null },
      { kind: 'sequence', fromStopId: 'porto', toStopId: 'madrid', mode: null, label: null },
    ]);
  });

  it('has no sequence with fewer than two stops', () => {
    expect(sequenceConnections([])).toEqual([]);
    expect(sequenceConnections([{ id: 'lisbon', legMode: 'train' }])).toEqual([]);
  });

  it('keeps a connection only while both of its stops are on the route', () => {
    const route = new Set(['lisbon', 'porto']);
    expect(joinsRoute({ fromStopId: 'lisbon', toStopId: 'porto' }, route)).toBe(true);
    expect(joinsRoute({ fromStopId: 'lisbon', toStopId: 'madrid' }, route)).toBe(false);
    expect(joinsRoute({ fromStopId: 'madrid', toStopId: 'porto' }, route)).toBe(false);
    // A stop is never connected to itself.
    expect(joinsRoute({ fromStopId: 'lisbon', toStopId: 'lisbon' }, route)).toBe(false);
  });

  it('tells two plans B apart by their way of travel and label, and spots the same one twice', () => {
    const train = {
      kind: 'alternate' as const,
      fromStopId: 'lisbon',
      toStopId: 'porto',
      mode: 'train' as const,
      label: null,
    };
    expect(connectionKey(train)).toBe(connectionKey({ ...train }));
    expect(connectionKey(train)).not.toBe(connectionKey({ ...train, mode: 'bus' }));
    expect(connectionKey(train)).not.toBe(connectionKey({ ...train, label: 'Night train' }));
    expect(connectionKey(train)).not.toBe(connectionKey({ ...train, kind: 'custom' }));
    expect(connectionKey(train)).not.toBe(
      connectionKey({ ...train, fromStopId: 'porto', toStopId: 'lisbon' }),
    );
  });
});
