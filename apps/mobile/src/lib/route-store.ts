/**
 * One trip's route while it is being edited, and the queue that saves it. It lives outside the screen, so leaving the
 * board never drops an edit: what the server does not have yet stays here and is sent again until it is accepted. One
 * request at a time, so two saves can never land in the wrong order.
 */
import { pushHistory, type Stop } from './route';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/** `retry` is false when sending the same route again cannot help (refused, signed out, trip gone). */
export type SendResult = { ok: true; stamped: readonly string[] } | { ok: false; retry: boolean };

export interface RouteState {
  /** What the person made of the route; null while it is still the server's. */
  readonly edited: readonly Stop[] | null;
  readonly canUndo: boolean;
  readonly save: SaveState;
  /** Countries whose visa the last saves stamped. */
  readonly stamped: readonly string[];
}

export const SAVE_DELAY = 800;
export const RETRY_DELAY = 15_000;

export const NO_ROUTE: RouteState = { edited: null, canUndo: false, save: 'idle', stamped: [] };

/** Every route being edited, whatever screen or trip: leaving the account has to reach them all. */
const open = new Set<RouteStore>();

/** Before signing out: what the server does not have yet gets one last try, without holding the person for long. */
export async function sendRoutes(limit = 4000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all([...open].map((store) => store.flush())),
    new Promise((resolve) => (timer = setTimeout(resolve, limit))),
  ]);
  clearTimeout(timer);
}

/** The session ended: nothing still waiting may be sent as the next account. */
export function dropRoutes(): void {
  for (const store of [...open]) store.drop();
}

export class RouteStore {
  private state = NO_ROUTE;
  private base: readonly Stop[] | null = null;
  private history: readonly (readonly Stop[])[] = [];
  /** Consecutive edits with the same tag (typing one note) are one step of Undo. */
  private tag: string | null = null;
  private dirty = false;
  private revision = 0;
  private flight: { revision: number; done: Promise<boolean> } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly send: (stops: readonly Stop[]) => Promise<SendResult>,
    /** Nobody is looking and nothing is waiting: the store can be forgotten. */
    private readonly onIdle: () => void = () => {},
  ) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      this.settle();
    };
  };

  readonly getState = () => this.state;

  /** What the server answers. With nothing of ours waiting, it is the truth again. */
  load(base: readonly Stop[]) {
    this.base = base;
    if (this.state.edited && !this.dirty && !this.flight) this.set({ edited: null });
  }

  readonly change = (
    edit: (current: readonly Stop[]) => readonly Stop[],
    tag: string | null = null,
  ): readonly Stop[] => {
    const before = this.state.edited ?? this.base;
    if (!before) return [];
    const next = edit(before);
    if (next === before) return before;
    if (tag === null || tag !== this.tag) this.history = pushHistory(this.history, before);
    this.tag = tag;
    this.apply(next);
    return next;
  };

  readonly undo = (): readonly Stop[] => {
    const previous = this.history.at(-1);
    if (!previous) return this.state.edited ?? this.base ?? [];
    this.history = this.history.slice(0, -1);
    this.tag = null;
    this.apply(previous);
    return previous;
  };

  /** Ends a run of tagged edits: the next one is a new step of Undo. */
  readonly seal = () => {
    this.tag = null;
  };

  readonly clearStamped = () => this.set({ stamped: [] });

  /** Sends what is waiting now. True when the server has everything. */
  readonly flush = (): Promise<boolean> => {
    const { flight } = this;
    if (flight) {
      const newer = this.revision !== flight.revision;
      return newer ? flight.done.then(() => this.flush()) : flight.done;
    }
    this.stopTimer();
    if (!this.dirty || !this.state.edited) return Promise.resolve(true);
    const { revision } = this;
    this.dirty = false;
    this.set({ save: 'saving' });
    const done = this.send(this.state.edited)
      .catch((): SendResult => ({ ok: false, retry: true }))
      .then((result) => {
        this.flight = null;
        if (result.ok) {
          this.set({
            save: this.dirty ? 'saving' : 'saved',
            ...(result.stamped.length > 0 ? { stamped: result.stamped } : {}),
          });
        } else if (open.has(this)) {
          this.dirty = true;
          this.set({ save: 'failed' });
          if (result.retry) this.schedule(RETRY_DELAY);
        }
        this.settle();
        return result.ok;
      });
    this.flight = { revision, done };
    return done;
  };

  /** Forgets everything that is not on the server. */
  drop() {
    open.delete(this);
    this.stopTimer();
    this.dirty = false;
    this.history = [];
    this.set({ edited: null, save: 'idle', stamped: [] });
    this.settle();
  }

  private apply(next: readonly Stop[]) {
    open.add(this);
    this.dirty = true;
    this.revision += 1;
    this.set({ edited: next, save: 'saving' });
    this.schedule(SAVE_DELAY);
  }

  private schedule(delay: number) {
    this.stopTimer();
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private stopTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private settle() {
    if (this.listeners.size > 0 || this.flight || this.dirty) return;
    open.delete(this);
    this.onIdle();
  }

  private set(patch: Partial<RouteState>) {
    this.state = { ...this.state, ...patch, canUndo: this.history.length > 0 };
    for (const listener of this.listeners) listener();
  }
}
