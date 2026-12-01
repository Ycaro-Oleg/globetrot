import { describe, expect, it } from 'vitest';
import {
  connectionBows,
  connectionsBody,
  fromApiConnections,
  liveConnections,
  sameConnection,
  toConnectionsPayload,
  type BoardConnection,
} from './board-connections';

const plan = (from: string, to: string, extra: Partial<BoardConnection> = {}): BoardConnection => ({
  kind: 'alternate',
  from,
  to,
  mode: null,
  label: '',
  ...extra,
});
const stops = [{ id: 'gn:lisbon' }, { id: 'gn:porto' }, { id: 'gn:madrid' }];
const ids = new Map([
  ['gn:lisbon', '0193c0a8-0000-7000-8000-000000000001'],
  ['gn:porto', '0193c0a8-0000-7000-8000-000000000002'],
  ['gn:madrid', '0193c0a8-0000-7000-8000-000000000003'],
]);

describe('board connections', () => {
  it('reads what the person drew from the API, by the board’s stop ids, and leaves the sequence out', () => {
    const destinations = [...ids].map(([placeKey, id]) => ({ id, placeKey }));
    expect(
      fromApiConnections(
        [
          { kind: 'sequence', fromStopId: ids.get('gn:lisbon')!, toStopId: ids.get('gn:porto')! },
          {
            kind: 'alternate',
            fromStopId: ids.get('gn:lisbon')!,
            toStopId: ids.get('gn:porto')!,
            mode: 'bus',
            label: 'Night bus',
          },
          { kind: 'custom', fromStopId: ids.get('gn:madrid')!, toStopId: 'gone', label: null },
          { kind: 'custom', fromStopId: ids.get('gn:madrid')!, toStopId: ids.get('gn:lisbon')! },
        ],
        destinations,
      ),
    ).toEqual([
      plan('gn:lisbon', 'gn:porto', { mode: 'bus', label: 'Night bus' }),
      { kind: 'custom', from: 'gn:madrid', to: 'gn:lisbon', mode: null, label: '' },
    ]);
  });

  it('keeps only connections whose two stops are on the route', () => {
    const list = [
      plan('gn:lisbon', 'gn:porto'),
      plan('gn:porto', 'gn:rome'),
      plan('gn:porto', 'gn:porto'),
    ];
    expect(liveConnections(list, stops)).toEqual([plan('gn:lisbon', 'gn:porto')]);
  });

  it('turns stop ids into the server’s, skips stops not saved yet and sends a duplicate once', () => {
    const list = [
      plan('gn:lisbon', 'gn:porto', { mode: 'bus', label: '  Night bus ' }),
      plan('gn:lisbon', 'gn:porto', { mode: 'bus', label: 'Night bus' }),
      { ...plan('gn:madrid', 'gn:lisbon'), kind: 'custom' as const, label: ' ' },
      plan('gn:porto', 'gn:valencia'),
    ];
    const withValencia = [...stops, { id: 'gn:valencia' }];
    expect(toConnectionsPayload(list, withValencia, ids)).toEqual({
      connections: [
        {
          fromStopId: ids.get('gn:lisbon'),
          toStopId: ids.get('gn:porto'),
          kind: 'alternate',
          mode: 'bus',
          label: 'Night bus',
        },
        {
          fromStopId: ids.get('gn:madrid'),
          toStopId: ids.get('gn:lisbon'),
          kind: 'custom',
          mode: null,
          label: null,
        },
      ],
    });
  });

  it('changes its body only when what would be saved changes', () => {
    const one = [plan('gn:lisbon', 'gn:porto', { label: 'Night bus' })];
    expect(connectionsBody(one, stops)).toBe(
      connectionsBody([plan('gn:lisbon', 'gn:porto', { label: ' Night bus ' })], stops),
    );
    expect(connectionsBody(one, stops)).not.toBe(connectionsBody([], stops));
    // A connection whose stop left the route is not saved.
    expect(connectionsBody(one, [{ id: 'gn:lisbon' }])).toBe(connectionsBody([], stops));
  });

  it('tells the same connection twice from two plans B by different ways', () => {
    const train = plan('gn:lisbon', 'gn:porto', { mode: 'train' });
    expect(sameConnection(train, { ...train, label: ' ' })).toBe(true);
    expect(sameConnection(train, { ...train, mode: 'bus' })).toBe(false);
    expect(sameConnection(train, { ...train, from: 'gn:porto', to: 'gn:lisbon' })).toBe(false);
  });

  it('bows a plan B away from the leg, a free link past it, and each further one more', () => {
    const bows = connectionBows([
      plan('gn:lisbon', 'gn:porto'),
      plan('gn:porto', 'gn:lisbon'),
      { ...plan('gn:lisbon', 'gn:porto'), kind: 'custom' },
      plan('gn:porto', 'gn:madrid'),
    ]);
    expect(bows[0]).toBeLessThan(0);
    expect(bows[1]).toBeLessThan(bows[0]!);
    expect(bows[2]).toBeGreaterThan(0.2);
    expect(bows[3]).toBe(bows[0]);
  });
});
