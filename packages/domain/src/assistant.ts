/**
 * Pip, the optional AI companion (business rules, "AI (Pip)"): it only proposes a change list that the person
 * previews, partly applies and can undo. These are the kinds of change Pip may propose and the limits on asking.
 */

export const PIP_CHANGE_KINDS = [
  'addStop',
  'removeStop',
  'setNights',
  'reorder',
  'addPlace',
  'addChecklistItem',
  'addExpense',
  'setMonthly',
] as const;
export type PipChangeKind = (typeof PIP_CHANGE_KINDS)[number];

export const PROPOSAL_STATUSES = ['proposed', 'applied', 'discarded', 'undone'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/** Why a person reports an answer of Pip's, and how long the note they may add is. */
export const PIP_REPORT_REASONS = ['wrong', 'unsafe', 'offensive', 'other'] as const;
export type PipReportReason = (typeof PIP_REPORT_REASONS)[number];
export const PIP_REPORT_NOTE_MAX = 500;

/** Longest request a person may type. */
export const PIP_REQUEST_MAX = 500;
/** Most changes one proposal may carry: enough for about a week planned day by day (three places a day). */
export const PIP_CHANGES_MAX = 24;
/** Highest trip day Pip may schedule a place on, and how many days of the plan it sees. */
export const PIP_DAY_MAX = 90;
/** How long after applying a proposal it can be undone. */
export const PIP_UNDO_HOURS = 24;
/** "Fill this pin": how many real places the map may offer Pip, how far from the stop they may be, and how long
 * each one's name and kind may be.
 */
export const PIP_SPOT_CANDIDATES_MAX = 40;
export const PIP_SPOT_CANDIDATE_RADIUS_KM = 40;
export const PIP_SPOT_NAME_MAX_LENGTH = 120;
export const PIP_SPOT_KIND_MAX_LENGTH = 40;

export interface ProposalState {
  readonly status: ProposalStatus;
  readonly decidedAt: Date | null;
}

/** A proposal moves only forward: proposed → applied → undone, or proposed → discarded. */
export function canDecide(
  proposal: ProposalState,
  action: 'apply' | 'discard' | 'undo',
  now: Date,
): boolean {
  if (action === 'apply' || action === 'discard') return proposal.status === 'proposed';
  if (proposal.status !== 'applied' || !proposal.decidedAt) return false;
  return now.getTime() - proposal.decidedAt.getTime() <= PIP_UNDO_HOURS * 60 * 60 * 1000;
}
