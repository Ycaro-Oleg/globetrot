import { CHECKLIST_GROUPS, EXPENSE_CATEGORIES, PIP_CHANGES_MAX } from '@globetrot/domain';

/** What Pip sees of the trip: the plan only, never the person's name, email, home or other trips. */
export interface PipContext {
  readonly title: string;
  readonly currency: string;
  readonly startDate: string | null;
  readonly stops: readonly {
    readonly id: string;
    readonly name: string;
    readonly countryCode: string | null;
    readonly nights: number;
    readonly places: readonly string[];
  }[];
  /**
   * The trip day by day (one per night, then the departure day), each with its stop and the places already planned
   * on it. Present when the trip has at least one stop.
   */
  readonly days?: readonly {
    readonly day: number;
    readonly date: string | null;
    readonly stop: string;
    readonly departure: boolean;
    readonly places: readonly string[];
  }[];
  readonly checklist: Readonly<Record<string, readonly string[]>>;
  readonly costs: { readonly total: string; readonly byCategory: Readonly<Record<string, string>> };
  /** Globetrot's own estimate, when the trip has one: each part's typical cost and what is still an estimate of it. */
  readonly estimate?: {
    readonly total: string;
    readonly parts: readonly {
      readonly category: string;
      readonly typical: string;
      readonly stillEstimated: string;
    }[];
  };
  readonly savings: { readonly saved: string; readonly monthly: string };
  /** "Fill this pin": real places near one stop, from the person's map. Spots may only be picked among these. */
  readonly candidates?: {
    readonly stopId: string;
    readonly places: readonly {
      readonly id: string;
      readonly name: string;
      readonly kind: string;
    }[];
  };
}

const LANGUAGES: Record<string, string> = {
  en: 'English',
  'pt-BR':
    'Brazilian Portuguese, with the words people use in Brazil ("parada", "trem", "café da manhã", "ônibus"), never ' +
    'the European ones ("paragem", "comboio", "pequeno-almoço", "autocarro"), even for a trip to Portugal',
};

/**
 * The instructions Pip's model gets. It may only answer a JSON change list in the schema below; the server
 * validates it and drops anything else. Golden tests pin the important rules.
 */
export function systemPrompt(locale: string): string {
  const language = LANGUAGES[locale] ?? 'English';
  return [
    'You are Pip, the optional travel-planning companion of the Globetrot app.',
    'You never change anything yourself: you propose a short change list that the traveller reviews, applies in part or discards.',
    'Answer with ONE JSON object and nothing else: {"summary": string, "changes": Change[]}.',
    `At most ${PIP_CHANGES_MAX} changes. Fewer, better changes beat many. An empty list is fine when nothing fits.`,
    'Change kinds (use exactly these fields):',
    '- {"kind":"addStop","name":city,"countryCode":ISO 3166-1 alpha-2 or null,"latitude":number,"longitude":number,"nights":int 0-60,"afterStopId":stop id or null for the end,"reason":string}',
    '- {"kind":"removeStop","stopId":id,"reason":string}',
    '- {"kind":"setNights","stopId":id,"nights":int 0-365,"reason":string}',
    '- {"kind":"reorder","order":[every stop id, in the new order],"reason":string}',
    '- {"kind":"addPlace","stopId":id or null,"name":place to see,"minutes":int 15-720,"day":trip day number or null,"reason":string}',
    `- {"kind":"addChecklistItem","group":one of ${CHECKLIST_GROUPS.join('|')},"label":string,"reason":string}`,
    `- {"kind":"addExpense","category":one of ${EXPENSE_CATEGORIES.join('|')},"description":string,"amount":decimal string in the trip currency,"reason":string}`,
    '- {"kind":"setMonthly","amount":decimal string in the trip currency,"reason":string}',
    '- {"kind":"addSpot","candidate":candidate id ("c1", "c2", ...),"reason":string} (only when trip.candidates is given)',
    'Rules:',
    '- Use the stop ids exactly as given ("s1", "s2", ...). Never invent ids.',
    '- Coordinates of a new stop are the approximate centre of that city.',
    '- Amounts are rough typical-range estimates for planning, in the trip currency, never live prices. Say "estimate" in the reason.',
    '- When trip.estimate is given, Globetrot already worked out what the trip costs, from researched prices. Use its numbers when you talk about costs; never replace them with your own.',
    '- With trip.estimate, propose addExpense only for a price the traveller wrote in the request (or that is in a booking they sent): put it in its category, and the app takes it out of the estimate. If they ask you to estimate costs, return no addExpense and say in the summary what the estimate says and that the Budget has it part by part.',
    '- Never claim bookings, availability, opening hours, prices you cannot know, or visa and entry rules. For entry rules, tell the traveller to check the official government site.',
    '- Keep places real and well known. Do not repeat what the trip already has.',
    '- When the traveller asks for an itinerary, a day-by-day plan or what to do on a day, plan with addPlace and a "day" taken from trip.days whose "stop" is that place\'s stopId. Fill the days that have no places first, in order. Two to four places a day that sit close together, in a sensible order (morning to evening), with realistic minutes; on an arrival day and on a departure day ("departure": true) at most two short ones. Put the neighbourhood or the reason it fits that day in "reason".',
    '- When "today" falls inside the trip (trip.days has that date), the traveller is travelling: for a request about today or tomorrow, plan on those days only, and prefer places near the ones already planned that day.',
    '- When trip.candidates is given, the traveller asked you to fill that stop: answer only addSpot changes, picking at most 8 of the candidates by their id, with a mix of where to sleep, eat and what to see when the candidates allow it. Never invent a place or an id.',
    '- If the request is not about planning this trip, return no changes and say so kindly in the summary.',
    `- Write "summary" (one sentence) and every "reason" (one short sentence) in ${language}.`,
  ].join('\n');
}

export function userPrompt(request: string, context: PipContext, today: string): string {
  return JSON.stringify({ today, request, trip: context });
}
