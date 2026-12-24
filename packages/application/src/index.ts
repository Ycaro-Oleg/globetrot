/**
 * @globetrot/application: commands and queries with authorization, idempotency and audit; ports for adapters
 * (ADR-0006). No HTTP, database or UI imports: adapters pass their implementations in through `Ports`.
 */
import { createSuggestDayPlaces } from './days/ideas';
import { createTripPhotos } from './photos/operations';
import { createGetPreferences, createUpdatePreferences } from './preferences/operations';
import {
  createCreateTripFromShare,
  createGetTripShare,
  createShareTrip,
  createUnshareTrip,
} from './trips/share';
import {
  createAcceptInvite,
  createCreateInvite,
  createGetTripMembers,
  createLeaveTrip,
  createPreviewInvite,
  createRemoveMember,
  createRevokeInvite,
} from './members/operations';
import { createGetGroupMoney, createSetShares, createUpdateMyMoney } from './members/money';
import { createGetDeparture, createSetDepartureStep } from './habit/departure';
import { createCheckIn, createGetHabit } from './habit/operations';
import { createGetMiles, createSetMiles, createSetTripMiles } from './miles/operations';
import { createGetAdminMetrics } from './admin/metrics';
import { createGetInboundToken } from './inbound/inbound';
import {
  createClaimReferral,
  createGetReferral,
  createRedeemPassCredit,
} from './billing/referrals';
import {
  createGetBilling,
  createOpenBillingPortal,
  createSyncStorePurchases,
  createStartCheckout,
  guardReadOnly,
} from './billing/operations';
import type { Ports } from './ports';
import { createGetCurrentUser } from './queries/get-current-user';
import {
  createArchiveTrip,
  createCreateTrip,
  createGetTrip,
  createListTrips,
  createUpdateTrip,
} from './trips/operations';

export const PACKAGE_NAME = '@globetrot/application' as const;

export type { Actor } from './actor';
export { assertOwner } from './authorization';
export { billingSchema } from './billing/operations';
export { groupMoneySchema } from './members/money';
export { departureSchema, departureStepSchema } from './habit/departure';
export { habitSchema } from './habit/operations';
export { savingsHistorySchema } from './budget/history';
export { referralSchema } from './billing/referrals';
export { adminMetricsSchema } from './admin/metrics';
export {
  createInboundEmail,
  inboundRequest,
  type InboundEmail,
  type InboundOutcome,
} from './inbound/inbound';
export { milesSchema_ as milesViewSchema } from './miles/operations';
export {
  confirmInterestResultSchema,
  createInterestList,
  interestOriginSchema,
  interestTokenFields,
  joinInterestFields,
  joinInterestResultSchema,
  leaveInterestResultSchema,
  type ConfirmInterestResult,
  type InterestEntryPatch,
  type InterestEntryRow,
  type InterestHasher,
  type InterestLinks,
  type InterestList,
  type InterestListStore,
  type InterestListTransaction,
} from './interest/interest-list';
export {
  createDepartureReminders,
  type DepartureNoticeStore,
  type DepartureReminders,
  type DepartureTarget,
} from './habit/departure-reminders';
export {
  createWeeklyReminders,
  type WeeklyNoticeStore,
  type WeeklyReminders,
  type WeeklyTarget,
} from './habit/weekly-reminders';
export {
  createNotifier,
  type Notice,
  type NoticeKind,
  type NoticeTopic,
  type Notifier,
  type PushDevice,
  type PushDeviceStore,
  type PushMessage,
  type PushPort,
} from './notifications/notifier';
export {
  COUNTDOWN_DAYS,
  createCountdownNotices,
  daysBetween,
  type CountdownStore,
  type CountdownTarget,
} from './notifications/countdown';
export {
  inviteCreatedSchema,
  invitePreviewSchema,
  inviteRoleSchema,
  tripMembersSchema,
} from './members/operations';
export { dayIdeasSchema } from './days/ideas';
export {
  placePhotoSchema,
  sharedTripPhotosSchema,
  tripPhotosSchema,
  type SharedTripPhotos,
} from './photos/operations';
export {
  createSharedTrips,
  createTripFromShareFields,
  SHARE_SLUG,
  sharedTripSchema,
  tripShareSchema,
  type SharedTripView,
} from './trips/share';
export {
  createPaymentEvents,
  type PaymentEvent,
  type PaymentEvents,
  type PaymentOutcome,
} from './billing/payment-events';
export {
  createTrialReminders,
  type TrialNoticeKind,
  type TrialNoticeStore,
  type TrialNoticeTarget,
} from './billing/trial-reminders';
export { canonicalJson } from './canonical-json';
export {
  ApplicationError,
  ForbiddenError,
  IdempotencyKeyReusedError,
  NotFoundError,
  PlanLimitError,
  RateLimitedError,
  UnauthenticatedError,
  UnavailableError,
  ValidationError,
  type FieldIssue,
} from './errors';
export {
  emailErrorCode,
  renderEmail,
  type EmailData,
  type EmailMessage,
  type EmailPort,
  type EmailSendFailure,
  type EmailTemplate,
  type RenderedEmail,
} from './email/templates';
import {
  createCreateExpense,
  createDeleteExpense,
  createGetBudget,
  createListExpenses,
  createUpdateExpense,
  createUpdateSavings,
} from './budget/operations';
import { createGetSavingsHistory } from './budget/history';
import {
  createAddChecklistItems,
  createDeleteChecklistItem,
  createGetChecklist,
  createUpdateChecklistItem,
} from './checklists/operations';
import {
  createAddDayPlace,
  createListDayPlaces,
  createMoveDayPlace,
  createPlanMapSpots,
  createRemoveDayPlace,
} from './days/operations';
import { createCreateTripFromExample } from './examples/operations';
import { createCreateTripFromSuggestion } from './examples/suggestion';
import { createReversePlace, createSearchCities, createSearchPlaces } from './places/operations';
import {
  createListDestinations,
  createListVisas,
  createReplaceDestinations,
} from './destinations/operations';
import { createListConnections, createReplaceConnections } from './connections/operations';
import {
  createAddComment,
  createCopyRoute,
  createCreatePost,
  createDeleteComment,
  createDeletePost,
  createGetCommunityMe,
  createGetDiscover,
  createGetPerson,
  createGetPost,
  createListComments,
  createListFeed,
  createListPersonPosts,
  createReportPost,
  createSetCommentLike,
  createSetPostReaction,
  createSetRelation,
  createUpdateHandle,
  createUpdatePost,
} from './community/operations';
import { createGetMedia, createUploadMedia } from './media/operations';
import {
  createDeleteAccount,
  createDeleteTrip,
  createExportAccount,
  createRegisterPushToken,
  createRemovePushToken,
} from './account/operations';
import {
  createApplyProposal,
  createAskPip,
  createDiscardProposal,
  createListProposals,
  createReportProposal,
  createUndoProposal,
} from './assistant/operations';
export { defineOperation, type Operation } from './operation';
export type {
  CityIndexPort,
  GeocodingPort,
  PlaceResult,
  SightResult,
  PlacePhoto,
  PhotoSearchPort,
  NotablePlace,
  NotablePlacesPort,
  RateLimiter,
  ChecklistItemPatch,
  CommentRecord,
  CommentWithStats,
  CommunityProfileRecord,
  CommunityReader,
  CommunityWriter,
  AccountReader,
  AccountWriter,
  AiPort,
  BillingAccount,
  BillingReader,
  BillingWriter,
  CheckoutItem,
  PaymentIssueKind,
  PaymentsPort,
  ShareReader,
  ShareWriter,
  TripShareRecord,
  SubscriptionRecord,
  BillingProvider,
  StoreBillingPort,
  AssistantReader,
  AssistantWriter,
  ProposalRecord,
  ProposalReport,
  FeedScope,
  MediaReader,
  MediaRecord,
  MediaWriter,
  PhotoRecord,
  StoragePort,
  NewPost,
  PersonRecord,
  PostAttachmentRecord,
  PostPatch,
  PostRecord,
  PostStatsRecord,
  ChecklistItemRecord,
  ChecklistReader,
  ChecklistWriter,
  NewChecklistItem,
  AuditEventInput,
  AuditLog,
  AuditMetadata,
  Clock,
  ConnectionReader,
  ConnectionRecord,
  ConnectionWriter,
  DestinationReader,
  DestinationRecord,
  DestinationWriter,
  NewConnection,
  ExpensePatch,
  ExpenseReader,
  ExpenseRecord,
  ExpenseWriter,
  NewExpense,
  SavingsReader,
  SavingsRecord,
  SavingsWriter,
  NewDestination,
  StopSpotRecord,
  StopTodoRecord,
  VisaReader,
  VisaRecord,
  VisaWriter,
  IdempotencyStart,
  IdempotencyStore,
  IdGenerator,
  NewTrip,
  Ports,
  PreferencesPatch,
  PreferencesReader,
  PreferencesRecord,
  PreferencesWriter,
  Transaction,
  TripPatch,
  TripReader,
  TripRecord,
  TripWriter,
  UnitOfWork,
  UserReader,
  UserRecord,
} from './ports';
export {
  createGetCurrentUser,
  currentUserSchema,
  type CurrentUser,
} from './queries/get-current-user';
export {
  createTripFields,
  currencySchema,
  dateSchema,
  statusSchema,
  titleSchema,
  tripIdSchema,
  tripSchema,
  updateTripBodySchema,
  tripCreatedSchema,
  type TripView,
} from './trips/schemas';
export { idempotencyKeySchema } from './trips/operations';

export {
  budgetChangeSchema,
  budgetSchema,
  expenseChangeSchema,
  expenseCreateFields,
  expenseFields,
  expenseListSchema,
  expenseSchema,
  savingsFields,
  type BudgetView,
  type ExpenseView,
} from './budget/schemas';

export {
  PLACE_LOOKUPS_PER_MINUTE,
  placeSchema,
  reversePlaceInput,
  searchPlacesInput,
} from './places/operations';

export {
  EXAMPLE_TRIP_IDS,
  EXAMPLE_TRIPS,
  exampleStopName,
  findExampleTrip,
  type ExampleStop,
  type ExampleTrip,
  type ExampleTripId,
} from './examples/catalog';
export { createTripFromExampleFields } from './examples/operations';
export { createTripFromSuggestionFields } from './examples/suggestion';

export {
  addChecklistItemsFields,
  CHECKLIST_MAX_ITEMS,
  checklistItemSchema,
  checklistSchema,
  stampsEarnedSchema,
  updateChecklistItemFields,
  type ChecklistItemView,
  type ChecklistView,
} from './checklists/schemas';

export {
  addDayPlaceFields,
  DAY_PLACES_MAX,
  dayPlaceSchema,
  dayPlanChangeSchema,
  dayPlanSchema,
  moveDayPlaceFields,
  type DayPlaceView,
  type DayPlanView,
} from './days/schemas';

export {
  destinationFields,
  destinationListSchema,
  destinationSchema,
  replaceDestinationsBody,
  replaceDestinationsResult,
  stopSpotSchema,
  stopTodoSchema,
  visaListSchema,
  visaSchema,
  type DestinationView,
  type VisaView,
} from './destinations/schemas';

export {
  connectionFields,
  connectionListSchema,
  connectionSchema,
  replaceConnectionsBody,
  type ConnectionView,
} from './connections/schemas';

export {
  countrySchema,
  DEFAULT_PREFERENCES,
  localeSchema,
  preferencesSchema,
  preferredCurrencySchema,
  timeZoneSchema,
  unitsSchema,
  updatePreferencesBodySchema,
  type PreferencesView,
} from './preferences/schemas';

export {
  attachmentSchema,
  commentFields,
  commentListSchema,
  communityMeSchema,
  createPostFields,
  discoverSchema,
  feedQuery,
  feedSchema,
  handleSchema,
  personPageSchema,
  personSchema,
  postSchema,
  reportFields,
  toggleFields,
  updateHandleFields,
  updatePostFields,
  type CommentView,
  type CommunityMeView,
  type DiscoverView,
  type FeedView,
  type PersonPageView,
  type PersonView,
  type PostView,
} from './community/schemas';

export {
  mediaSchema,
  photoFields,
  photoSchema,
  type MediaView,
  type PhotoView,
} from './media/schemas';
export { mediaKey } from './media/operations';
export {
  createMaintenance,
  IDEMPOTENCY_KEEP_DAYS,
  STRAY_OBJECT_HOURS,
  UNPLACED_MEDIA_HOURS,
  type MaintenanceReport,
  type MaintenanceStore,
} from './maintenance/maintenance';
export {
  applyProposalFields,
  askPipFields,
  pipChangeSchema,
  proposalListSchema,
  proposalDecisionSchema,
  proposalReportSchema,
  proposalSchema,
  reportProposalFields,
  type PipChange,
  type ProposalView,
} from './assistant/schemas';
export { systemPrompt, userPrompt, type PipContext } from './assistant/prompt';
export { createErrorReporter, type ErrorReporter } from './monitoring/report';
export {
  ACCOUNT_EXPORT_VERSION,
  accountExportSchema,
  deleteAccountFields,
  pushTokenSchema,
  registerPushTokenFields,
} from './account/operations';

/** Composition root: every operation, wired to the given ports. */
export function createApplication(ports: Ports) {
  const operations = {
    getCurrentUser: createGetCurrentUser({ users: ports.users }),
    listTrips: createListTrips(ports),
    getTrip: createGetTrip(ports),
    createTrip: createCreateTrip(ports),
    updateTrip: createUpdateTrip(ports),
    archiveTrip: createArchiveTrip(ports),
    listDestinations: createListDestinations(ports),
    createTripFromExample: createCreateTripFromExample(ports),
    createTripFromSuggestion: createCreateTripFromSuggestion(ports),
    createTripFromShare: createCreateTripFromShare(ports),
    searchPlaces: createSearchPlaces(ports),
    searchCities: createSearchCities(ports),
    reversePlace: createReversePlace(ports),
    getChecklist: createGetChecklist(ports),
    addChecklistItems: createAddChecklistItems(ports),
    updateChecklistItem: createUpdateChecklistItem(ports),
    deleteChecklistItem: createDeleteChecklistItem(ports),
    listDayPlaces: createListDayPlaces(ports),
    addDayPlace: createAddDayPlace(ports),
    planMapSpots: createPlanMapSpots(ports),
    moveDayPlace: createMoveDayPlace(ports),
    removeDayPlace: createRemoveDayPlace(ports),
    getBudget: createGetBudget(ports),
    listExpenses: createListExpenses(ports),
    createExpense: createCreateExpense(ports),
    updateExpense: createUpdateExpense(ports),
    deleteExpense: createDeleteExpense(ports),
    updateSavings: createUpdateSavings(ports),
    replaceDestinations: createReplaceDestinations(ports),
    listConnections: createListConnections(ports),
    replaceConnections: createReplaceConnections(ports),
    listVisas: createListVisas(ports),
    getPreferences: createGetPreferences(ports),
    updatePreferences: createUpdatePreferences(ports),
    listFeed: createListFeed(ports),
    getPost: createGetPost(ports),
    listComments: createListComments(ports),
    getPerson: createGetPerson(ports),
    listPersonPosts: createListPersonPosts(ports),
    getCommunityMe: createGetCommunityMe(ports),
    getDiscover: createGetDiscover(ports),
    createPost: createCreatePost(ports),
    updatePost: createUpdatePost(ports),
    deletePost: createDeletePost(ports),
    setPostLike: createSetPostReaction(ports, 'like'),
    setPostSave: createSetPostReaction(ports, 'save'),
    addComment: createAddComment(ports),
    deleteComment: createDeleteComment(ports),
    setCommentLike: createSetCommentLike(ports),
    setFollow: createSetRelation(ports, 'follow'),
    setMute: createSetRelation(ports, 'mute'),
    reportPost: createReportPost(ports),
    copyRoute: createCopyRoute(ports),
    updateHandle: createUpdateHandle(ports),
    uploadMedia: createUploadMedia(ports),
    getMedia: createGetMedia(ports),
    exportAccount: createExportAccount(ports),
    deleteAccount: createDeleteAccount(ports),
    registerPushToken: createRegisterPushToken(ports),
    removePushToken: createRemovePushToken(ports),
    deleteTrip: createDeleteTrip(ports),
    askPip: createAskPip(ports),
    listProposals: createListProposals(ports),
    applyProposal: createApplyProposal(ports),
    discardProposal: createDiscardProposal(ports),
    undoProposal: createUndoProposal(ports),
    reportProposal: createReportProposal(ports),
    getBilling: createGetBilling(ports),
    startCheckout: createStartCheckout(ports),
    openBillingPortal: createOpenBillingPortal(ports),
    syncStorePurchases: createSyncStorePurchases(ports),
    getTripShare: createGetTripShare(ports),
    getTripMembers: createGetTripMembers(ports),
    createInvite: createCreateInvite(ports),
    revokeInvite: createRevokeInvite(ports),
    previewInvite: createPreviewInvite(ports),
    acceptInvite: createAcceptInvite(ports),
    removeMember: createRemoveMember(ports),
    leaveTrip: createLeaveTrip(ports),
    getGroupMoney: createGetGroupMoney(ports),
    updateMyMoney: createUpdateMyMoney(ports),
    setShares: createSetShares(ports),
    getHabit: createGetHabit(ports),
    getDeparture: createGetDeparture(ports),
    setDepartureStep: createSetDepartureStep(ports),
    getSavingsHistory: createGetSavingsHistory(ports),
    checkIn: createCheckIn(ports),
    getReferral: createGetReferral(ports),
    claimReferral: createClaimReferral(ports),
    redeemPassCredit: createRedeemPassCredit(ports),
    getMiles: createGetMiles(ports),
    setMiles: createSetMiles(ports),
    setTripMiles: createSetTripMiles(ports),
    getAdminMetrics: createGetAdminMetrics(ports),
    getInboundToken: createGetInboundToken(ports),
    shareTrip: createShareTrip(ports),
    unshareTrip: createUnshareTrip(ports),
    suggestDayPlaces: createSuggestDayPlaces(ports),
    tripPhotos: createTripPhotos(ports),
  };
  // After the trial, without a plan, the account is read-only: every command but a few passes this guard.
  return Object.fromEntries(
    Object.entries(operations).map(([name, operation]) => [name, guardReadOnly(operation, ports)]),
  ) as typeof operations;
}
export type Application = ReturnType<typeof createApplication>;
