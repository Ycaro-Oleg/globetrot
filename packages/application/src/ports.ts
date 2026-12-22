import type { Notifier } from './notifications/notifier';
import type { PaymentEvent } from './billing/payment-events';
import type {
  PostAudience,
  PostKind,
  ReportReason,
  MotionChoice,
  ThemeChoice,
  SightKind,
  SpotKind,
  SubscriptionState,
  PriceCurrency,
  TripPassState,
  MilesProgram,
  TripStatus,
  TripVisibility,
  UnitSystem,
} from '@globetrot/domain';
import type { Actor } from './actor';

/**
 * What the application layer needs from the outside world. Adapters implement these ports (apps/api wires
 * them; the SQL lives in packages/db), and unit tests use in-memory fakes.
 */

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly emailVerified: boolean;
}

export interface UserReader {
  findById(userId: string): Promise<UserRecord | null>;
}

// --- Trips ---------------------------------------------------------------------------------------------

export interface TripRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  /** Calendar date `YYYY-MM-DD`, or null. */
  readonly startDate: string | null;
  readonly currency: string;
  readonly status: TripStatus;
  readonly visibility: TripVisibility;
  /** The community route post this trip was copied from, if any. */
  readonly copiedFromPostId?: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewTrip {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly startDate: string | null;
  readonly currency: string;
  readonly status: TripStatus;
  readonly visibility: TripVisibility;
  /** Set when the trip is a copy of a community route post. */
  readonly copiedFromPostId?: string | null;
  readonly createdAt: Date;
}

/** Only the fields present are changed. `startDate: null` clears the date. */
export interface TripPatch {
  readonly title?: string | undefined;
  readonly startDate?: string | null | undefined;
  readonly currency?: string | undefined;
  readonly status?: TripStatus | undefined;
}

/** What a member of someone else's trip may do (ADR-0024): change the plan, or only read it. */
export type MemberRole = 'editor' | 'viewer';
/** How the actor reaches a trip: as its owner or as a member. */
export type TripAccess = 'owner' | MemberRole;

export interface TripReader {
  /** By id alone: the caller decides, with `loadTripFor`, whether the actor may see the record. */
  findById(id: string): Promise<TripRecord | null>;
  /** The actor's role on someone else's trip, or null when they are not a member. */
  roleOf(tripId: string, userId: string): Promise<MemberRole | null>;
  /** Trips the user is a member of (not the ones they own), newest first; archived ones only when asked. */
  listShared(
    userId: string,
    options: { readonly includeArchived: boolean },
  ): Promise<(TripRecord & { readonly role: MemberRole })[]>;
  /** Newest first. Archived trips only when `includeArchived`. */
  listByOwner(
    ownerId: string,
    options: { readonly includeArchived: boolean },
  ): Promise<TripRecord[]>;
  /** The owner's trips (not archived) copied from these route posts: post id to trip id. */
  copiesOf(ownerId: string, postIds: readonly string[]): Promise<Map<string, string>>;
}

export interface TripWriter extends TripReader {
  insert(trip: NewTrip): Promise<TripRecord>;
  update(id: string, patch: TripPatch, updatedAt: Date): Promise<TripRecord>;
}

// --- Preferences ---------------------------------------------------------------------------------------

export interface PreferencesRecord {
  readonly locale: string;
  readonly currency: string;
  readonly homeCountry: string | null;
  readonly nationality: string | null;
  readonly timeZone: string | null;
  readonly units: UnitSystem;
  readonly theme: ThemeChoice;
  readonly motion: MotionChoice;
  /** The city the person usually leaves from, or null. */
  readonly homeCity: string | null;
  /** Where that city is, when it was picked from the city list; null when typed or unknown. */
  readonly homePoint: { readonly latitude: number; readonly longitude: number } | null;
  readonly pipOptIn: boolean;
  readonly weeklyReminder: boolean;
  readonly departureReminder: boolean;
  /** Push notifications about the trips (ADR-0040). */
  readonly tripNotifications: boolean;
  /** The person's Pip: hat, outfit, bag and bag colour (values from the domain's lists). */
  readonly pipLook: { hat: string; outfit: string; bag: string; bagColor: string };
  /** Pip's name as the person chose it, or null for "Pip". */
  readonly pipName: string | null;
}

/** Only the fields present are written. `null` clears country, nationality or time zone. */
export interface PreferencesPatch {
  readonly locale?: string | undefined;
  readonly currency?: string | undefined;
  readonly homeCountry?: string | null | undefined;
  readonly nationality?: string | null | undefined;
  readonly timeZone?: string | null | undefined;
  readonly units?: UnitSystem | undefined;
  readonly theme?: ThemeChoice | undefined;
  readonly motion?: MotionChoice | undefined;
  readonly homeCity?: string | null | undefined;
  readonly homePoint?: { readonly latitude: number; readonly longitude: number } | null | undefined;
  readonly pipOptIn?: boolean | undefined;
  readonly weeklyReminder?: boolean | undefined;
  readonly departureReminder?: boolean | undefined;
  readonly tripNotifications?: boolean | undefined;
  readonly pipLook?: { hat: string; outfit: string; bag: string; bagColor: string } | undefined;
  readonly pipName?: string | null | undefined;
}

export interface PreferencesReader {
  /** `null` until the user saved something (or signed up through the API hook). */
  find(userId: string): Promise<PreferencesRecord | null>;
}

export interface PreferencesWriter extends PreferencesReader {
  /** Creates the row with defaults for what the patch leaves out, or changes only the fields in the patch. */
  upsert(userId: string, patch: PreferencesPatch, now: Date): Promise<PreferencesRecord>;
}

// --- Destinations (a trip's route) ---------------------------------------------------------------------

export interface DestinationRecord {
  readonly id: string;
  readonly tripId: string;
  /** 0-based order on the route. */
  readonly position: number;
  readonly placeKey: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly nights: number;
  readonly note: string | null;
  readonly legMode: string | null;
  readonly visited: boolean;
  /** The route between the stop's spots is drawn (A, B, C… in the order of `spots`). */
  readonly spotRoute: boolean;
  readonly spots: readonly StopSpotRecord[];
  readonly todos: readonly StopTodoRecord[];
  readonly photos: readonly PhotoRecord[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A photo placed on a stop or a post: an uploaded image and the words that describe it. */
export interface PhotoRecord {
  readonly mediaId: string;
  readonly alt: string;
}

/** A place to see at a stop. */
export interface StopSpotRecord {
  readonly name: string;
  /** Missing on spots saved before kinds existed: read as a sight. */
  readonly kind?: SpotKind;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly done: boolean;
}
/** A thing to do for a stop. */
export interface StopTodoRecord {
  readonly text: string;
  readonly done: boolean;
}

export interface NewDestination {
  readonly id: string;
  readonly placeKey: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly nights: number;
  readonly note: string | null;
  readonly legMode: string | null;
  readonly visited: boolean;
  /** The route between the stop's spots is drawn (A, B, C… in the order of `spots`). */
  readonly spotRoute: boolean;
  readonly spots: readonly StopSpotRecord[];
  readonly todos: readonly StopTodoRecord[];
  readonly photos: readonly PhotoRecord[];
}

export interface DestinationReader {
  /** In route order. */
  listByTrip(tripId: string): Promise<DestinationRecord[]>;
  /** The trips with a stop that shows this photo (so a trip's members may see it). */
  tripIdsWithPhoto(mediaId: string): Promise<string[]>;
}

export interface DestinationWriter extends DestinationReader {
  /** Replaces the trip's whole route with `items` (position = index) and returns what is stored. */
  replaceForTrip(
    tripId: string,
    items: readonly NewDestination[],
    now: Date,
  ): Promise<DestinationRecord[]>;
}

// --- Connections between pins (a trip's stops) ---------------------------------------------------------

/** A connection the person drew between two stops (`alternate` or `custom`). The sequence is never stored. */
export interface ConnectionRecord {
  readonly id: string;
  readonly tripId: string;
  /** A stop's id. Not a foreign key: the route is replaced as a whole, so the operations prune the rest. */
  readonly fromStopId: string;
  readonly toStopId: string;
  readonly kind: string;
  /** How they would travel, or null. */
  readonly mode: string | null;
  readonly label: string | null;
  /** 0-based order of the trip's connections. */
  readonly position: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewConnection {
  readonly id: string;
  readonly fromStopId: string;
  readonly toStopId: string;
  readonly kind: string;
  readonly mode: string | null;
  readonly label: string | null;
  /** When the connection was first drawn (kept across saves while it stays the same). */
  readonly createdAt: Date;
}

export interface ConnectionReader {
  /** In their order. */
  listByTrip(tripId: string): Promise<ConnectionRecord[]>;
}

export interface ConnectionWriter extends ConnectionReader {
  /** Replaces the trip's connections with `items` (position = index) and returns what is stored. */
  replaceForTrip(
    tripId: string,
    items: readonly NewConnection[],
    now: Date,
  ): Promise<ConnectionRecord[]>;
}

// --- Visas (commemorative passport stamps) -------------------------------------------------------------

export interface VisaRecord {
  readonly userId: string;
  readonly countryCode: string;
  readonly city: string;
  readonly stampedAt: Date;
}

export interface VisaReader {
  /** Newest first. */
  listByUser(userId: string): Promise<VisaRecord[]>;
}

export interface VisaWriter extends VisaReader {
  /** Stamps the countries the person has no visa for yet; returns only the new stamps. */
  stampMissing(
    userId: string,
    entries: readonly { countryCode: string; city: string }[],
    now: Date,
  ): Promise<VisaRecord[]>;
}

// --- Budget (expenses and savings) ---------------------------------------------------------------------

export interface ExpenseRecord {
  readonly id: string;
  readonly tripId: string;
  readonly category: string;
  readonly status: string;
  readonly description: string;
  /** What was typed, in minor units of `currency`. */
  readonly amountMinor: bigint;
  readonly currency: string;
  /** The same cost in the trip's currency (what totals add up). */
  readonly tripAmountMinor: bigint;
  readonly fxRate: string | null;
  readonly fxSource: string | null;
  readonly fxAsOf: string | null;
  /** The onboarding's rough guess for the whole trip: it counts minus every other cost (at most one per trip). */
  readonly guess: boolean;
  /** The parts of the guess in minor units of the trip's currency, or null when only the total is known. */
  readonly guessLines: { category: string; amountMinor: string }[] | null;
  /** Who paid it, on a trip planned together (ADR-0025); null when nobody said. */
  readonly paidBy: string | null;
  /** The stop it belongs to (a stay in Lisbon), or null for the whole trip. Cleared when the stop leaves the route. */
  readonly destinationId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type NewExpense = Omit<
  ExpenseRecord,
  'updatedAt' | 'paidBy' | 'destinationId' | 'guessLines'
> & {
  readonly guessLines?: ExpenseRecord['guessLines'];
  readonly paidBy?: string | null;
  readonly destinationId?: string | null;
};
/** A cost's role (guess or not) is set when it is created and never changed. */
export type ExpensePatch = Partial<
  Omit<ExpenseRecord, 'id' | 'tripId' | 'guess' | 'createdAt' | 'updatedAt'>
>;

export interface ExpenseReader {
  /** Newest first. */
  listByTrip(tripId: string): Promise<ExpenseRecord[]>;
  findById(id: string): Promise<ExpenseRecord | null>;
}

export interface ExpenseWriter extends ExpenseReader {
  insert(expense: NewExpense): Promise<ExpenseRecord>;
  update(id: string, patch: ExpensePatch, updatedAt: Date): Promise<ExpenseRecord>;
  delete(id: string): Promise<void>;
  countByTrip(tripId: string): Promise<number>;
}

export interface SavingsRecord {
  readonly tripId: string;
  readonly savedMinor: bigint;
  readonly monthlyMinor: bigint;
  /** The most the trip should cost, or `null` without a ceiling. */
  readonly ceilingMinor: bigint | null;
}

export interface SavingsReader {
  /** `null` until the trip's savings were set. */
  find(tripId: string): Promise<SavingsRecord | null>;
  /** The person's check-ins on the trip, newest week first (at most a year's worth). */
  listCheckins(tripId: string, userId: string): Promise<CheckinRecord[]>;
  /** Everyone's check-ins on the trip added up per week, oldest week first (at most two years' worth). */
  listTripCheckins(tripId: string): Promise<CheckinRecord[]>;
  /** The person's miles per programme (ADR-0030). */
  listMiles(
    userId: string,
  ): Promise<{ readonly program: MilesProgram; readonly balance: number }[]>;
  /** The miles the person put towards a trip, per programme. */
  listTripMiles(
    tripId: string,
    userId: string,
  ): Promise<{ readonly program: MilesProgram; readonly miles: number }[]>;
}

/** One weekly check-in (ADR-0026). */
export interface CheckinRecord {
  readonly week: string;
  readonly amountMinor: bigint;
}

export interface SavingsWriter extends SavingsReader {
  /** Sets a programme's balance; zero removes it (and what was put towards trips from it). */
  setMiles(userId: string, program: MilesProgram, balance: number, at: Date): Promise<void>;
  /** Sets how many miles of a programme go towards a trip; zero removes it. */
  setTripMiles(
    tripId: string,
    userId: string,
    program: MilesProgram,
    miles: number,
    at: Date,
  ): Promise<void>;
  /** Records the week's check-in; answers the amount it replaced (null for a first check-in that week). */
  upsertCheckin(row: {
    readonly tripId: string;
    readonly userId: string;
    readonly week: string;
    readonly amountMinor: bigint;
    readonly createdAt: Date;
  }): Promise<bigint | null>;
  upsert(
    tripId: string,
    patch: {
      readonly savedMinor?: bigint | undefined;
      readonly monthlyMinor?: bigint | undefined;
      /** `null` clears the ceiling. */
      readonly ceilingMinor?: bigint | null | undefined;
    },
    now: Date,
  ): Promise<SavingsRecord>;
}

// --- Checklists ----------------------------------------------------------------------------------------

export interface ChecklistItemRecord {
  readonly id: string;
  readonly tripId: string;
  readonly group: string;
  readonly label: string;
  readonly done: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type NewChecklistItem = Omit<ChecklistItemRecord, 'updatedAt'>;
export type ChecklistItemPatch = Partial<Pick<ChecklistItemRecord, 'label' | 'done'>>;

/** A readiness stamp the trip earned, and the day it was first earned (`YYYY-MM-DD`). */
export interface StampRecordRow {
  readonly milestone: string;
  readonly earnedOn: string;
}

export interface ChecklistReader {
  /** In the order the items were added. */
  listByTrip(tripId: string): Promise<ChecklistItemRecord[]>;
  findById(id: string): Promise<ChecklistItemRecord | null>;
  /** The stamps the trip has earned, each with its first day. */
  stamps(tripId: string): Promise<StampRecordRow[]>;
  /** The steps until departure marked as done (ADR-0044). */
  departureDone(tripId: string): Promise<string[]>;
}

export interface ChecklistWriter extends ChecklistReader {
  insertMany(items: readonly NewChecklistItem[]): Promise<ChecklistItemRecord[]>;
  update(id: string, patch: ChecklistItemPatch, updatedAt: Date): Promise<ChecklistItemRecord>;
  delete(id: string): Promise<void>;
  countByTrip(tripId: string): Promise<number>;
  /** Records stamps earned for the first time; one already recorded keeps its first day. */
  addStamps(tripId: string, stamps: readonly StampRecordRow[]): Promise<void>;
  /** Marks a step until departure as done, or not (`doneAt` null). */
  setDepartureDone(tripId: string, step: string, doneAt: Date | null): Promise<void>;
}

// --- Day plan (places to see, each on a day or not yet) -----------------------------------------------

export interface DayPlaceRecord {
  readonly id: string;
  readonly tripId: string;
  /** The stop it belongs to; a stop that no longer exists reads as none. */
  readonly destinationId: string | null;
  readonly name: string;
  readonly minutes: number;
  /** 1-based trip day, or null for "No day". */
  readonly day: number | null;
  readonly position: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type NewDayPlace = Omit<DayPlaceRecord, 'updatedAt'>;

export interface DayPlaceReader {
  /** In trip order. */
  listByTrip(tripId: string): Promise<DayPlaceRecord[]>;
  findById(id: string): Promise<DayPlaceRecord | null>;
}

export interface DayPlaceWriter extends DayPlaceReader {
  insert(row: NewDayPlace): Promise<DayPlaceRecord>;
  /** Gives each listed place its new day and position. */
  placeMany(
    entries: readonly {
      readonly id: string;
      readonly day: number | null;
      readonly position: number;
    }[],
    updatedAt: Date,
  ): Promise<void>;
  delete(id: string): Promise<void>;
}

// --- Community -----------------------------------------------------------------------------------------

/** What a route, visa or goal post shows: copied when it was published, never a live link to a trip. */
export type PostAttachmentRecord =
  | {
      readonly kind: 'route';
      readonly title: string;
      readonly nights: number;
      readonly stops: readonly {
        readonly placeKey: string;
        readonly name: string;
        readonly countryCode: string | null;
        readonly region: string | null;
        readonly latitude: number;
        readonly longitude: number;
        readonly nights: number;
      }[];
      /** The planned total (major units, exact), only when the author chose to show it. */
      readonly total: { readonly amount: string; readonly currency: string } | null;
    }
  | {
      readonly kind: 'visa';
      readonly countryCode: string;
      readonly city: string;
      readonly stampedAt: string;
      readonly ordinal: number;
    }
  | {
      readonly kind: 'goal';
      readonly tripTitle: string;
      readonly readyMonth: string;
      readonly reached: boolean;
    };

export interface CommunityProfileRecord {
  readonly userId: string;
  readonly handle: string;
}

/** A person as the community shows them. */
export interface PersonRecord {
  readonly userId: string;
  readonly handle: string;
  readonly name: string;
  readonly pipLook: { hat: string; outfit: string; bag: string; bagColor: string } | null;
}

export interface PostRecord {
  readonly id: string;
  readonly authorId: string;
  readonly kind: PostKind;
  readonly body: string;
  readonly placeName: string | null;
  readonly placeCountry: string | null;
  readonly audience: PostAudience;
  readonly attachment: PostAttachmentRecord | null;
  readonly photos: readonly PhotoRecord[];
  readonly createdAt: Date;
  readonly editedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly hiddenAt: Date | null;
}

export type NewPost = Omit<PostRecord, 'editedAt' | 'deletedAt' | 'hiddenAt'>;

export interface PostPatch {
  readonly body?: string;
  readonly editedAt?: Date;
  readonly deletedAt?: Date | null;
  readonly hiddenAt?: Date | null;
}

/** What one viewer sees about a post besides its content. */
export interface PostStatsRecord {
  readonly likes: number;
  readonly liked: boolean;
  readonly saved: boolean;
  readonly comments: number;
  /** Someone the viewer follows who liked it, or null. */
  readonly likedBy: string | null;
}

export interface CommentRecord {
  readonly id: string;
  readonly postId: string;
  readonly authorId: string;
  readonly body: string;
  readonly createdAt: Date;
  readonly deletedAt: Date | null;
}

export interface CommentWithStats extends CommentRecord {
  readonly likes: number;
  readonly liked: boolean;
}

/** Which feed: everything the viewer may see, only people they follow (and themselves), or one author. */
export type FeedScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'following' }
  | { readonly kind: 'author'; readonly authorId: string };

export interface CommunityReader {
  findProfile(userId: string): Promise<CommunityProfileRecord | null>;
  findProfileByHandle(handle: string): Promise<CommunityProfileRecord | null>;
  /** Name, handle and Pip of each listed person who has a community profile. */
  people(userIds: readonly string[]): Promise<PersonRecord[]>;
  /**
   * Newest first, at most `limit`, older than `before` (a post id: ids are time-ordered) when given. Applies the
   * visibility rule (`canSeePost`) for `viewerId`.
   */
  feed(input: {
    readonly viewerId: string;
    readonly scope: FeedScope;
    readonly before?: string | undefined;
    readonly limit: number;
  }): Promise<PostRecord[]>;
  findPost(id: string): Promise<PostRecord | null>;
  /** Live posts that show this image. */
  postsWithMedia(mediaId: string): Promise<PostRecord[]>;
  /** How `viewerId` relates to each listed person. */
  relations(
    viewerId: string,
    userIds: readonly string[],
  ): Promise<{ following: Set<string>; muted: Set<string> }>;
  hasReported(viewerId: string, postId: string): Promise<boolean>;
  stats(viewerId: string, postIds: readonly string[]): Promise<Map<string, PostStatsRecord>>;
  /** A post's comments in order, without deleted ones or those by people the viewer muted. */
  comments(viewerId: string, postId: string): Promise<CommentWithStats[]>;
  findComment(id: string): Promise<CommentRecord | null>;
  /** People with recent public posts whom the viewer neither follows nor muted, most active first. */
  suggestions(
    viewerId: string,
    since: Date,
    limit: number,
  ): Promise<{ userId: string; posts: number }[]>;
  /** Countries most tagged on recent public posts. */
  trending(since: Date, limit: number): Promise<{ countryCode: string; posts: number }[]>;
  personStats(userId: string): Promise<{ posts: number; followers: number; following: number }>;
  countPostsSince(authorId: string, since: Date): Promise<number>;
  countCommentsSince(authorId: string, since: Date): Promise<number>;
}

export interface CommunityWriter extends CommunityReader {
  /** `false` when the handle is taken. */
  createProfile(userId: string, handle: string, now: Date): Promise<boolean>;
  /** `false` when the handle is taken. */
  updateHandle(userId: string, handle: string): Promise<boolean>;
  insertPost(post: NewPost): Promise<void>;
  updatePost(id: string, patch: PostPatch): Promise<void>;
  setLike(postId: string, userId: string, on: boolean, now: Date): Promise<void>;
  setSave(postId: string, userId: string, on: boolean, now: Date): Promise<void>;
  setCommentLike(commentId: string, userId: string, on: boolean, now: Date): Promise<void>;
  insertComment(comment: Omit<CommentRecord, 'deletedAt'>): Promise<void>;
  setCommentDeleted(id: string, deletedAt: Date | null): Promise<void>;
  setFollow(followerId: string, followeeId: string, on: boolean, now: Date): Promise<void>;
  setMute(userId: string, mutedId: string, on: boolean, now: Date): Promise<void>;
  /** Records the report once per person; answers how many people reported the post. */
  report(postId: string, reporterId: string, reason: ReportReason, now: Date): Promise<number>;
}

// --- Media (uploaded images) ---------------------------------------------------------------------------

export interface MediaRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly width: number;
  readonly height: number;
  readonly createdAt: Date;
}

export interface MediaReader {
  findById(id: string): Promise<MediaRecord | null>;
  findMany(ids: readonly string[]): Promise<MediaRecord[]>;
}

export interface MediaWriter extends MediaReader {
  insert(record: MediaRecord): Promise<void>;
  countSince(ownerId: string, since: Date): Promise<number>;
}

/** Object storage for the bytes (S3-compatible). Keys are chosen by the application, never by a client. */
export interface StoragePort {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** `null` when there is no such object. */
  get(key: string): Promise<Uint8Array | null>;
  /** Removes the object; a missing one is not an error. */
  delete(key: string): Promise<void>;
  /** Keys under a prefix, a page at a time (`next` continues; null at the end). */
  list(prefix: string, after?: string): Promise<{ keys: string[]; next: string | null }>;
}

// --- Account (export and deletion) --------------------------------------------------------------------

export interface AccountReader {
  /** Everything the account holds, as plain JSON (never password hashes or tokens); null without the user. */
  exportFor(userId: string): Promise<Record<string, unknown> | null>;
}

export interface AccountWriter extends AccountReader {
  /** Ids of the account's uploads, read before deleting it. */
  mediaIdsOf(userId: string): Promise<string[]>;
  /** Deletes the user and everything they own. The audit log keeps its rows (no personal data in them). */
  deleteAccount(userId: string): Promise<void>;
  /** Deletes an archived trip of `ownerId` and everything in it; `false` when there is no such trip. */
  deleteArchivedTrip(tripId: string, ownerId: string): Promise<boolean>;
  /** Stores a device's push token for the user; a token another account held moves to this one (ADR-0038). */
  savePushToken(userId: string, token: string, platform: string, at: Date): Promise<void>;
  /** Forgets one of the user's push tokens; `false` when the user holds no such token. */
  removePushToken(userId: string, token: string): Promise<boolean>;
}

// --- Pip (AI proposals) --------------------------------------------------------------------------------

export interface ProposalRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly tripId: string;
  readonly request: string;
  readonly summary: string;
  readonly changes: unknown[];
  readonly status: string;
  readonly applied: number[];
  readonly undo: unknown;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
}

/** Why the person reported one of Pip's answers. */
export interface ProposalReport {
  readonly proposalId: string;
  readonly reason: string;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface AssistantReader {
  findProposal(id: string): Promise<ProposalRecord | null>;
  /** Newest first. */
  listProposals(tripId: string, limit: number): Promise<ProposalRecord[]>;
  /** How many times the person asked an AI in a window (each costs tokens, answered or not). */
  countRequestsSince(userId: string, since: Date): Promise<number>;
  /** Whose forwarding address a token is (ADR-0032), or null. */
  findInboundUser(token: string): Promise<string | null>;
}

export interface AssistantWriter extends AssistantReader {
  /** The account's forwarding token, made with `candidate` the first time. */
  ensureInboundToken(userId: string, candidate: string, at: Date): Promise<string>;
  insertProposal(
    record: Omit<ProposalRecord, 'applied' | 'undo' | 'decidedAt' | 'status'>,
  ): Promise<void>;
  updateProposal(
    id: string,
    patch: {
      readonly status: string;
      readonly decidedAt: Date;
      readonly applied?: number[];
      readonly undo?: unknown;
    },
  ): Promise<void>;
  /** Keeps the proposal's one report, replacing another; `false` when the same report is already there. */
  saveReport(report: ProposalReport): Promise<boolean>;
  recordUsage(row: {
    readonly id: string;
    readonly userId: string;
    readonly provider: string;
    readonly model: string;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly createdAt: Date;
  }): Promise<void>;
}

/**
 * A language model that answers one JSON object for a system and a user message. Adapters (DeepSeek today) keep
 * their keys on the server. `null` means the provider is not configured or did not answer.
 */
export interface AiPort {
  completeJson(input: {
    readonly system: string;
    readonly user: string;
    readonly maxTokens: number;
  }): Promise<{
    readonly content: string;
    readonly provider: string;
    readonly model: string;
    readonly inputTokens: number;
    readonly outputTokens: number;
  } | null>;
}

// --- Places (geocoding) -------------------------------------------------------------------------------

/** A place a geocoder found. `key` is stable for the same place from the same provider. */
export interface PlaceResult {
  readonly key: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
  /** Who the data is from, to show with it (licence attribution). */
  readonly attribution: string;
}

/**
 * Looks places up by name or by point. Adapters (Geoapify today) keep their keys on the server. `null` means the
 * provider is not configured or did not answer; an empty list means it answered with nothing.
 */
/**
 * Cities from a built-in index (GeoNames, every city of 15 000 people or more): fast, free and always there, for
 * picking a home city or a destination. `language` picks the name shown when the query matched another name.
 */
export interface CityIndexPort {
  search(
    query: string,
    options: { readonly language: 'en' | 'pt-BR'; readonly limit: number },
  ): PlaceResult[];
}

export interface GeocodingPort {
  search(
    query: string,
    options: { readonly language: string; readonly limit: number },
  ): Promise<PlaceResult[] | null>;
  reverse(
    point: { readonly latitude: number; readonly longitude: number },
    options: { readonly language: string },
  ): Promise<PlaceResult | null | undefined>;
  /** Sights to visit around a point (museums, landmarks, parks…), best first; `null` when unavailable. */
  sights(
    point: { readonly latitude: number; readonly longitude: number },
    options: { readonly language: string; readonly limit: number },
  ): Promise<SightResult[] | null>;
}

export interface SightResult {
  readonly name: string;
  readonly kind: SightKind;
  readonly attribution: string;
}

// --- Photos ------------------------------------------------------------------------------------------

/**
 * A free photo to show with a place (ADR-0038): hotlinked from its provider, never stored. `credit` and `pageUrl`
 * are how the photo is credited (the photographer or author, and the photo's own page there).
 */
export interface PlacePhoto {
  /** About 1280-1920 px wide: covers. */
  readonly url: string;
  /** About 500-940 px wide: cards and thumbnails. */
  readonly thumbUrl: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  /** The photo's average colour (`#rrggbb`), shown while it loads. */
  readonly color: string | null;
  readonly credit: string | null;
  readonly source: 'pexels' | 'wikimedia';
  readonly pageUrl: string;
  /** The licence to name with it ("CC BY-SA 4.0"); `null` when the provider's own licence needs no notice. */
  readonly license: string | null;
}

/** Stock photos of a destination by name (Pexels today). `null`: not configured or not answering. */
export interface PhotoSearchPort {
  search(
    query: string,
    options: { readonly language: string; readonly limit: number },
  ): Promise<PlacePhoto[] | null>;
}

/** A place worth a visit near a point, with a photo of that very place. */
export interface NotablePlace {
  /** The encyclopedia article's title in the language asked for, without "(disambiguation)". */
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  /** The article, for "read more". */
  readonly url: string;
  /** What kind of sight it is, by its description: covers prefer nature, then historic monuments. */
  readonly kind: 'nature' | 'monument' | 'other';
  readonly photo: PlacePhoto;
}

/**
 * Notable places near a point, most notable first (Wikipedia today: articles with a free photo, longest first).
 * `null`: not answering.
 */
export interface NotablePlacesPort {
  near(
    point: { readonly latitude: number; readonly longitude: number },
    options: { readonly language: string; readonly limit: number },
  ): Promise<NotablePlace[] | null>;
}

/** Counts requests per key in a short window. `true` when this one is allowed. */
export interface RateLimiter {
  consume(key: string, limitPerMinute: number): boolean;
}

// --- Audit ---------------------------------------------------------------------------------------------

export type AuditMetadata = Readonly<Record<string, string | number | boolean | readonly string[]>>;

export interface AuditEventInput {
  readonly id: string;
  readonly occurredAt: Date;
  readonly actor: Actor;
  /** `<entity>.<verb>`, for example `trip.create`. */
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  /** Field *names* and non-personal enumerations only: never titles, names, emails or other user text. */
  readonly metadata: AuditMetadata;
}

/** Append-only. Written in the same transaction as the change it describes. */
export interface AuditLog {
  record(event: AuditEventInput): Promise<void>;
}

// --- Idempotency ---------------------------------------------------------------------------------------

export type IdempotencyStart =
  | { readonly state: 'new' }
  /** The same key and request were completed before: return `response` instead of doing the work again. */
  | { readonly state: 'replay'; readonly response: unknown }
  /** The key was used for a different request. */
  | { readonly state: 'mismatch' };

export interface IdempotencyStore {
  /** Reserves the key for this owner, or reports what an earlier use of it did. Safe under concurrency. */
  begin(input: {
    readonly ownerId: string;
    readonly key: string;
    readonly fingerprint: string;
    readonly createdAt: Date;
  }): Promise<IdempotencyStart>;
  /** Stores what a retry will get back. Called once, after `begin` returned `new`. */
  complete(ownerId: string, key: string, response: unknown): Promise<void>;
}

// --- Sharing a trip -------------------------------------------------------------------------------------

export interface TripShareRecord {
  readonly slug: string;
  readonly tripId: string;
  readonly ownerId: string;
  readonly showAmounts: boolean;
  /** The places planned on each day show on the page and go into a copy. */
  readonly showPlaces: boolean;
  readonly createdAt: Date;
}

export interface ShareReader {
  findByTrip(tripId: string): Promise<TripShareRecord | null>;
  findBySlug(slug: string): Promise<TripShareRecord | null>;
}

export interface ShareWriter extends ShareReader {
  insert(record: TripShareRecord): Promise<void>;
  setOptions(
    tripId: string,
    options: Pick<TripShareRecord, 'showAmounts' | 'showPlaces'>,
  ): Promise<void>;
  deleteByTrip(tripId: string): Promise<void>;
}

// --- Trip members and invites (ADR-0024) ---------------------------------------------------------------

export interface MemberRecord {
  readonly tripId: string;
  readonly userId: string;
  readonly name: string;
  readonly role: MemberRole;
  readonly joinedAt: Date;
}

export interface InviteRecord {
  readonly id: string;
  readonly tripId: string;
  /** SHA-256 of the link's token, hex: the token itself is never stored. */
  readonly tokenHash: string;
  readonly role: MemberRole;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

/** One person's money on a trip planned together (ADR-0025), in the trip's currency. */
export interface PersonMoneyRecord {
  readonly tripId: string;
  readonly userId: string;
  /** Their part in basis points; null for an equal split. */
  readonly shareBp: number | null;
  readonly savedMinor: bigint;
  readonly monthlyMinor: bigint;
}

export interface MemberReader {
  /** The trip's members (never the owner), oldest first. */
  listByTrip(tripId: string): Promise<MemberRecord[]>;
  /** Each person's part and savings on the trip (people without a row have the defaults). */
  listMoney(tripId: string): Promise<PersonMoneyRecord[]>;
  findInviteByHash(tokenHash: string): Promise<InviteRecord | null>;
  /** Invites not revoked and not expired at `now`, newest first. */
  listOpenInvites(tripId: string, now: Date): Promise<InviteRecord[]>;
}

export interface MemberWriter extends MemberReader {
  /** Adds a member; false (and nothing changed) when they already are one. */
  add(row: {
    readonly tripId: string;
    readonly userId: string;
    readonly role: MemberRole;
    readonly joinedAt: Date;
  }): Promise<boolean>;
  /** Removes a member; false when they were not one. */
  remove(tripId: string, userId: string): Promise<boolean>;
  insertInvite(row: Omit<InviteRecord, 'revokedAt'>): Promise<void>;
  /** Changes one person's savings, creating their row with the defaults if needed. */
  upsertMoney(
    tripId: string,
    userId: string,
    patch: { readonly savedMinor?: bigint; readonly monthlyMinor?: bigint },
    now: Date,
  ): Promise<void>;
  /** Sets everyone's part at once; `null` parts mean an equal split. */
  setShares(
    tripId: string,
    shares: readonly { readonly userId: string; readonly shareBp: number | null }[],
    now: Date,
  ): Promise<void>;
  revokeInvite(id: string, at: Date): Promise<void>;
}

// --- Billing (ADR-0019) --------------------------------------------------------------------------------

export interface BillingAccount {
  /** When the account was created: the trial runs from here. */
  readonly signedUpAt: Date;
  readonly subscription: SubscriptionState | null;
  /** Bought credits left (the ledger's sum). */
  readonly topUpBalance: number;
  /** Trip passes bought, valid or not (ADR-0023). */
  readonly passes: readonly TripPassState[];
  /** Free trip passes earned by referring friends and not used yet (ADR-0029). */
  readonly passCredits: number;
  /** Who charges the subscription, when there is one. */
  readonly provider: BillingProvider | null;
}

/** Who charges a subscription: Stripe on the web, or a store in the apps (through RevenueCat, ADR-0041). */
export type BillingProvider = 'stripe' | 'app_store' | 'play_store';

/** What the provider reported on a one-off payment (#195): only a full `refund` changes an entitlement. */
export type PaymentIssueKind = 'refund' | 'partial-refund' | 'dispute';

export interface SubscriptionRecord extends SubscriptionState {
  readonly providerCustomerId: string | null;
  readonly providerSubscriptionId: string | null;
  /** Stripe when absent. */
  readonly provider?: BillingProvider;
}

/** The stores' side of the account (RevenueCat, ADR-0041), read fresh: what to apply to make ours match theirs. */
export interface StoreBillingPort {
  eventsFor(userId: string): Promise<PaymentEvent[]>;
}

export interface BillingReader {
  findAccount(userId: string): Promise<BillingAccount | null>;
  /** The account a provider subscription belongs to, for webhooks. */
  findUserByProviderSubscription(providerSubscriptionId: string): Promise<string | null>;
  /** The provider's customer id for the account, once it has paid for anything. */
  findProviderCustomer(userId: string): Promise<string | null>;
  /** The provider's id of the account's subscription while it still renews (`active` or `past_due`). */
  findRenewingSubscription(userId: string): Promise<string | null>;
}

export interface BillingWriter extends BillingReader {
  /** Adds a ledger line; false (and nothing added) when `ref` was already used. */
  addCredits(row: {
    readonly id: string;
    readonly userId: string;
    readonly delta: number;
    readonly reason: 'top-up' | 'pip' | 'grant' | 'refund';
    readonly ref: string | null;
    readonly createdAt: Date;
  }): Promise<boolean>;
  /** The ledger line with that `ref` (a purchase's credits), or null. */
  findCreditLine(ref: string): Promise<{ readonly userId: string; readonly delta: number } | null>;
  /**
   * Revokes the trip pass bought with that payment (a full refund, #195); null when there is none, or it was
   * already revoked. A revoked pass no longer counts anywhere, and its payment still grants nothing again.
   */
  revokeTripPass(
    providerRef: string,
    at: Date,
  ): Promise<{ readonly userId: string; readonly tripId: string } | null>;
  /**
   * Records a refund or dispute the provider reported, for the owner: kind and payment id only, tied to no
   * account. False (and nothing added) when that provider event was already recorded.
   */
  recordPaymentIssue(row: {
    readonly id: string;
    readonly kind: PaymentIssueKind;
    readonly paymentRef: string;
    readonly providerEventId: string;
    readonly createdAt: Date;
  }): Promise<boolean>;
  saveSubscription(userId: string, record: SubscriptionRecord, updatedAt: Date): Promise<void>;
  /** The account's referral code, making it with `candidate` the first time. */
  ensureReferralCode(userId: string, candidate: string, at: Date): Promise<string>;
  /** Whose code it is, or null. */
  findReferrer(code: string): Promise<string | null>;
  /** Records who referred the account; false when it already has a referrer. */
  claimReferral(referredUserId: string, referrerUserId: string, at: Date): Promise<boolean>;
  /** How many accounts came through the person's link. */
  countReferrals(userId: string): Promise<number>;
  /**
   * When `referredUserId` was referred and not yet rewarded: marks it rewarded and gives the referrer a free pass
   * credit. Answers the referrer, or null when there was nothing to reward.
   */
  rewardReferral(referredUserId: string, creditId: string, at: Date): Promise<string | null>;
  /** Uses one of the person's free pass credits on a trip; answers its id, or null when none is left. */
  useCredit(userId: string, tripId: string, at: Date): Promise<string | null>;
  /** A trip pass bought in a store app, to use on any trip (ADR-0041); false when `ref` was already used. */
  grantPassCredit(row: {
    readonly id: string;
    readonly userId: string;
    readonly ref: string;
    readonly createdAt: Date;
  }): Promise<boolean>;
  /**
   * Takes back a pass credit whose payment was refunded: null when that payment gave none. `revoked` is true when
   * it was still unused and is gone now; false when it was used on a trip (then the trip's pass,
   * `credit:{id}`, is what is left to revoke) or already taken back. It is never granted again.
   */
  revokePassCredit(
    ref: string,
    at: Date,
  ): Promise<{ readonly id: string; readonly userId: string; readonly revoked: boolean } | null>;
  /** Records a trip pass; false (and nothing added) when `providerRef` was already used. */
  grantTripPass(row: {
    readonly id: string;
    readonly tripId: string;
    readonly userId: string;
    readonly purchasedAt: Date;
    readonly validUntil: Date;
    readonly providerRef: string;
  }): Promise<boolean>;
}

export type CheckoutItem = 'explorer' | 'voyager' | 'top-up' | 'top-up-small' | 'trip-pass';

/** The payment provider (Stripe, ADR-0019). `null` from a method means payments are not configured. */
export interface PaymentsPort {
  /** A hosted checkout page for a plan or a credit top-up; the caller sends the person there. */
  checkoutUrl(input: {
    readonly userId: string;
    readonly email: string;
    readonly item: CheckoutItem;
    readonly interval: 'month' | 'year';
    /** The currency the person sees prices in (their chosen currency when it is BRL, else USD). */
    readonly currency: PriceCurrency;
    /** The trip a pass is for; only with `trip-pass`. */
    readonly tripId?: string;
  }): Promise<string | null>;
  /** The provider's page to change the card, switch or cancel the plan. */
  portalUrl(input: { readonly providerCustomerId: string }): Promise<string | null>;
  /**
   * Ends a subscription at once, with no refund (#201: deleting the account; ADR-0042: a store plan taking over
   * from one whose renewal keeps failing): `canceled` (also when it already
   * was), `missing` (the provider no longer has it: nothing left to charge) or `off` (payments are off). Throws
   * when the provider does not confirm, so the caller stops before deleting anything. Safe to repeat.
   */
  cancelSubscription(input: {
    readonly providerSubscriptionId: string;
  }): Promise<'canceled' | 'missing' | 'off'>;
}

/** The internal dashboard's numbers (see `adminMetricsSchema`). */
export interface AdminMetricsView {
  readonly accounts: { total: number; last7: number; last30: number; verified: number };
  readonly trips: {
    active: number;
    created30: number;
    fromPlan30: number;
    fromExample30: number;
    byHand30: number;
    savingMonthly: number;
  };
  readonly checkinsByWeek: { week: string; count: number }[];
  readonly sharing: { invites30: number; joins30: number; inviters30: number };
  readonly retention: { cohort: number; week1: number; week4: number; week8: number };
  readonly money: { explorer: number; voyager: number; activePasses: number; referrals: number };
  /** Refunds and disputes on one-off payments in the last 30 days (#195). */
  readonly paymentIssues: { refunds: number; partialRefunds: number; disputes: number };
  /** Confirmation and reset emails that could not be sent (#204). */
  readonly emailFailures: {
    readonly verifyEmail: { last7: number; last30: number };
    readonly resetPassword: { last7: number; last30: number };
  };
  /** The pre-sales counts (#202), without internal and test accounts or entries. */
  readonly presales: PresalesMetricsView;
}

/** One value per language (#202): the account's language, or the interest-list entry's. */
export interface ByLanguage<T> {
  readonly en: T;
  readonly 'pt-BR': T;
}

/** The last 7 days and the 7 days before (#202), each split by language. */
export interface LastTwoWeeks<T> {
  readonly last7: ByLanguage<T>;
  readonly previous7: ByLanguage<T>;
}

/** Confirmed leads and sign-ups for one `utm_source` or `referrer_domain` (`null`: none sent). */
export interface PresalesOriginRow extends LastTwoWeeks<{ leads: number; signups: number }> {
  readonly value: string | null;
}

/** See `presalesMetricsSchema` for what each count means. */
export interface PresalesMetricsView {
  readonly leads: LastTwoWeeks<{ confirmed: number; pending: number; unsubscribed: number }>;
  readonly signups: LastTwoWeeks<{ total: number; confirmed: number }>;
  readonly activation: LastTwoWeeks<{
    measurable: number;
    activated: number;
    notYetMeasurable: number;
  }>;
  readonly planningIntent: LastTwoWeeks<{ trips: number; withPlan: number }>;
  readonly weekOneReturn: LastTwoWeeks<{ cohort: number; returned: number }>;
  readonly byOrigin: {
    readonly utmSource: PresalesOriginRow[];
    readonly referrerDomain: PresalesOriginRow[];
  };
}

// --- Transactions, time and ids ------------------------------------------------------------------------

/** What a mutation may touch. Everything in one `UnitOfWork.run` commits or rolls back together. */
export interface Transaction {
  readonly trips: TripWriter;
  readonly members: MemberWriter;
  readonly destinations: DestinationWriter;
  readonly connections: ConnectionWriter;
  readonly expenses: ExpenseWriter;
  readonly checklist: ChecklistWriter;
  readonly dayPlaces: DayPlaceWriter;
  readonly visas: VisaWriter;
  readonly savings: SavingsWriter;
  readonly preferences: PreferencesWriter;
  readonly community: CommunityWriter;
  readonly media: MediaWriter;
  readonly account: AccountWriter;
  readonly assistant: AssistantWriter;
  readonly billing: BillingWriter;
  readonly shares: ShareWriter;
  readonly audit: AuditLog;
  readonly idempotency: IdempotencyStore;
}

export interface UnitOfWork {
  run<T>(work: (transaction: Transaction) => Promise<T>): Promise<T>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  /** A new UUIDv7. */
  newId(): string;
  /** 128 random bits as 22 base64url characters: for secrets in links (a shared trip). */
  newToken(): string;
}

export interface Ports {
  readonly users: UserReader;
  /** Reads outside a transaction (queries). */
  readonly trips: TripReader;
  readonly members: MemberReader;
  readonly destinations: DestinationReader;
  readonly connections: ConnectionReader;
  readonly expenses: ExpenseReader;
  readonly checklist: ChecklistReader;
  readonly dayPlaces: DayPlaceReader;
  readonly visas: VisaReader;
  readonly savings: SavingsReader;
  readonly preferences: PreferencesReader;
  readonly community: CommunityReader;
  readonly media: MediaReader;
  readonly storage: StoragePort;
  readonly account: AccountReader;
  readonly assistant: AssistantReader;
  readonly billing: BillingReader;
  readonly payments: PaymentsPort;
  readonly shares: ShareReader;
  readonly ai: AiPort;
  readonly unitOfWork: UnitOfWork;
  /** Who may see the internal dashboard (ADR-0031). */
  readonly admins: { isAdmin(userId: string): Promise<boolean> };
  /** The internal dashboard's counts. */
  readonly metrics: { snapshot(now: Date): Promise<AdminMetricsView> };
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly geocoding: GeocodingPort;
  readonly cities: CityIndexPort;
  readonly photos: PhotoSearchPort;
  readonly notablePlaces: NotablePlacesPort;
  readonly rateLimiter: RateLimiter;
  /** Pushes to the people's phones (ADR-0040); absent where nothing sends them (tests, tools). */
  readonly notifier?: Notifier;
  /** The stores' purchases (RevenueCat, ADR-0041); absent while store billing is off. */
  readonly store?: StoreBillingPort;
}
