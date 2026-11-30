import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../pip/actions', () => ({}));

import { openPipDock, PIP_OPEN_EVENT } from './pip-dock';

describe("opening Pip's mini chat from a screen", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says no when no chat is on the page, so the link goes to Pip’s page', () => {
    expect(openPipDock('days')).toBe(false);
    vi.stubGlobal('document', { documentElement: { hasAttribute: () => false } });
    expect(openPipDock('days')).toBe(false);
  });

  it('opens the chat with the screen’s topic when the chat is on the page', () => {
    const target = new EventTarget();
    vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } });
    vi.stubGlobal('window', target);
    const heard = vi.fn();
    target.addEventListener(PIP_OPEN_EVENT, (event) =>
      heard((event as CustomEvent<{ topic?: string }>).detail.topic),
    );
    expect(openPipDock('budget')).toBe(true);
    expect(heard).toHaveBeenCalledWith('budget');
  });
});
