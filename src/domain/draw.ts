/**
 * Description: Draw solver that forms one gift circle while following a repeat rule and keeping
 *              some people apart, plus the check that a set of matches is valid. IDs are plain
 *              strings.
 * Author:      Alex
 * @packageDocumentation
 */
export type Pair = { giver: string; recipient: string };
/** A past match, with the exchange it's from and that exchange's place in the server's history. */
export type HistoryPair = Pair & { exchange: string; order: number };
/**
 * How a draw treats past matches: never repeat one, avoid the last few exchanges, or repeat only
 * when there's no other way.
 */
export type DrawMode = 'strict' | 'recent' | 'minimize';
/**
 * Settings for a draw. The limits stop the search on hard groups, and `random` and `now` can be
 * replaced in tests.
 */
export type DrawOptions = {
  mode: DrawMode;
  recentCount?: number;
  /** Sets of people who never draw each other, whatever the mode is. */
  apart?: string[][];
  maxNodes?: number;
  maxMilliseconds?: number;
  random?: () => number;
  now?: () => number;
};
/** Counts that describe a set of matches without saying what the matches are. */
export type Validation = {
  participantCount: number;
  assignmentCount: number;
  cycles: number;
  historicalRepeats: number;
  selfAssignments: number;
  missingAssignments: number;
  duplicateGivers: number;
  duplicateRecipients: number;
  unknownParticipants: number;
  valid: boolean;
};
/**
 * Thrown when a draw can't be made. `INPUT` means the settings are wrong, `IMPOSSIBLE` means no
 * circle exists, and `LIMIT` means the search ran out of time.
 */
export class DrawError extends Error {
  constructor(
    public code: 'INPUT' | 'IMPOSSIBLE' | 'LIMIT',
    message: string,
  ) {
    super(message);
  }
}
/** Makes one key for a giver and recipient. */
const edge = (a: string, b: string) => JSON.stringify([a, b]);

/**
 * Gets the past matches a draw must not repeat.
 *
 * @param history - Every known past match.
 * @param options - The draw's settings. Only `recent` mode leaves anything out.
 * @returns The matches from the latest exchanges in `recent` mode, or all of them otherwise.
 * @throws {@link DrawError} Thrown if the number of recent exchanges isn't between 1 and 100.
 */
export function restrictedHistory(history: HistoryPair[], options: DrawOptions): HistoryPair[] {
  if (options.mode !== 'recent') return history;
  const n = options.recentCount ?? 1;
  if (!Number.isInteger(n) || n < 1 || n > 100)
    throw new DrawError('INPUT', 'Recent history must be between 1 and 100.');
  const latest = [...new Map(history.map((h) => [h.exchange, h.order])).entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id]) => id);
  return history.filter((h) => latest.includes(h.exchange));
}

/**
 * Finds a set of people that's too big to keep apart. In a circle, someone else has to sit between
 * every two of them, so they can't be more than half of everyone taking part.
 *
 * @returns The set's people who are taking part, or null when every set fits.
 */
export function tooManyApart(participants: string[], apart: string[][]): string[] | null {
  const taking = new Set(participants);
  return (
    apart
      .map((set) => set.filter((id) => taking.has(id)))
      .find((set) => set.length > 1 && set.length * 2 > participants.length) ?? null
  );
}

/**
 * Checks that matches form exactly one circle through everyone. The database makes the same checks
 * before it saves a draw and again when it's locked in.
 *
 * @param participants - The id of everyone taking part.
 * @param pairs - The matches to check.
 * @param history - Past matches to count repeats against. Repeats don't make a draw invalid.
 * @returns Counts of each problem, with `valid` true when there are none.
 */
export function validateDraw(
  participants: string[],
  pairs: Pair[],
  history: Pair[] = [],
): Validation {
  const ids = new Set(participants),
    givers = new Set(pairs.map((p) => p.giver)),
    recipients = new Set(pairs.map((p) => p.recipient));
  const past = new Set(history.map((p) => edge(p.giver, p.recipient)));
  const mapping = new Map(pairs.map((p) => [p.giver, p.recipient]));
  const visited = new Set<string>();
  let cycles = 0;
  for (const id of ids) {
    if (visited.has(id)) continue;
    const path = new Set<string>();
    let cursor: string | undefined = id;
    while (cursor !== undefined && ids.has(cursor) && !visited.has(cursor) && !path.has(cursor)) {
      path.add(cursor);
      cursor = mapping.get(cursor);
    }
    if (cursor !== undefined && path.has(cursor)) cycles++;
    path.forEach((p) => visited.add(p));
  }
  const report: Validation = {
    participantCount: participants.length,
    assignmentCount: pairs.length,
    cycles,
    historicalRepeats: pairs.filter((p) => past.has(edge(p.giver, p.recipient))).length,
    selfAssignments: pairs.filter((p) => p.giver === p.recipient).length,
    missingAssignments: participants.filter((id) => !givers.has(id) || !recipients.has(id)).length,
    duplicateGivers: pairs.length - givers.size,
    duplicateRecipients: pairs.length - recipients.size,
    unknownParticipants: pairs.filter((p) => !ids.has(p.giver) || !ids.has(p.recipient)).length,
    valid: false,
  };
  report.valid =
    participants.length >= 2 &&
    ids.size === participants.length &&
    pairs.length === participants.length &&
    cycles === 1 &&
    report.selfAssignments === 0 &&
    report.missingAssignments === 0 &&
    report.duplicateGivers === 0 &&
    report.duplicateRecipients === 0 &&
    report.unknownParticipants === 0;
  return report;
}

/**
 * Draws names as one circle, so everyone gives once and receives once with no pairs or sub-groups.
 *
 * Searches random circles and backs up whenever one can't be finished. The `strict` and `recent`
 * rules are never relaxed, and neither is keeping people apart. In `minimize` mode it looks for the
 * fewest repeats, and prefers older ones.
 *
 * @param participants - The ids of 2 to 200 people.
 * @param history - Every known past match.
 * @param options - The repeat rule and search limits.
 * @returns The matches and their checks. `optimal` is false when time ran out before the draw was
 * proven to have the fewest repeats.
 * @throws {@link DrawError} Thrown if the input is invalid, no circle is possible, or time ran out.
 */
export function generateDraw(participants: string[], history: HistoryPair[], options: DrawOptions) {
  if (
    participants.length < 2 ||
    participants.length > 200 ||
    new Set(participants).size !== participants.length ||
    participants.some((p) => !p)
  )
    throw new DrawError('INPUT', 'Select between 2 and 200 distinct participants.');
  const random = options.random ?? Math.random,
    maxNodes = options.maxNodes ?? 250_000;
  const now = options.now ?? (() => performance.now()),
    deadline = now() + (options.maxMilliseconds ?? 3000);
  if (!Number.isInteger(maxNodes) || maxNodes < 1)
    throw new DrawError('INPUT', 'Invalid computation budget.');
  const restricted = new Set(
    restrictedHistory(history, options).map((p) => edge(p.giver, p.recipient)),
  );
  const apart = options.apart ?? [];
  if (tooManyApart(participants, apart))
    throw new DrawError('IMPOSSIBLE', 'Too many of these people are kept apart from each other.');
  const separate = new Set(apart.flatMap((set) => set.flatMap((a) => set.map((b) => edge(a, b)))));
  const allHistory = new Set(history.map((p) => edge(p.giver, p.recipient)));
  const orders = [...new Set(history.map((h) => h.order))].sort((a, b) => a - b);
  const recency = new Map<string, number>();
  history.forEach((h) =>
    recency.set(
      edge(h.giver, h.recipient),
      Math.max(recency.get(edge(h.giver, h.recipient)) ?? 0, orders.indexOf(h.order) + 1),
    ),
  );
  // one repeated match always costs more than every possible age penalty combined
  const repeatWeight = participants.length * (orders.length + 1) + 1;
  const cost = (a: string, b: string) =>
    allHistory.has(edge(a, b)) ? repeatWeight + (recency.get(edge(a, b)) ?? 0) : 0;
  const allowed = (a: string, b: string) =>
    a !== b &&
    !separate.has(edge(a, b)) &&
    (options.mode === 'minimize' || !restricted.has(edge(a, b)));
  const start = participants[0],
    path = [start],
    remaining = new Set(participants.slice(1));
  const sets = apart.map((set) => new Set(set));
  /**
   * Checks that the people left can still be spread out enough to keep every set apart. Without
   * this, big sets would leave the search stuck near the end of the circle over and over.
   */
  const spreads = () =>
    sets.every((set) => {
      const left = [...remaining].filter((id) => set.has(id)).length;
      // the spots right after the current person and right before the first one may be off limits
      const spots =
        remaining.size - Number(set.has(path[path.length - 1])) - Number(set.has(start));
      return left <= Math.ceil(spots / 2);
    });
  let best: string[] | undefined,
    bestCost = Infinity,
    nodes = 0,
    limited = false;
  function search(score: number) {
    if (++nodes > maxNodes || now() > deadline) {
      limited = true;
      return;
    }
    if (score >= bestCost) return;
    const current = path[path.length - 1];
    if (!remaining.size) {
      if (!allowed(current, start)) return;
      const total = score + (options.mode === 'minimize' ? cost(current, start) : 0);
      if (total < bestCost) {
        bestCost = total;
        best = [...path];
      }
      return;
    }
    const choices = [...remaining]
      .filter((next) => allowed(current, next))
      .map((id) => ({
        id,
        tie: random(),
        cost: options.mode === 'minimize' ? cost(current, id) : 0,
      }))
      .sort((a, b) => a.cost - b.cost || a.tie - b.tie);
    for (const next of choices) {
      if (bestCost === 0 || limited) break;
      remaining.delete(next.id);
      path.push(next.id);
      // make sure every remaining person can still give to someone left or back to the start
      const feasible =
        spreads() &&
        [...remaining].every(
          (id) => allowed(id, start) || [...remaining].some((other) => allowed(id, other)),
        );
      if (feasible) search(score + next.cost);
      path.pop();
      remaining.add(next.id);
    }
  }
  search(0);
  if (!best)
    throw new DrawError(
      limited ? 'LIMIT' : 'IMPOSSIBLE',
      limited
        ? 'Couldn’t find a draw in time. Try again, or loosen the repeat rule.'
        : 'No draw fits these rules. Allow repeats, or keep fewer people apart.',
    );
  const pairs = best.map((giver, i) => ({ giver, recipient: best![(i + 1) % best!.length] }));
  const report = validateDraw(participants, pairs, history);
  if (!report.valid) throw new Error('Internal draw validation failed.');
  return { pairs, report, optimal: !limited || bestCost === 0, nodes };
}
