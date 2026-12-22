/**
 * Description: Checks a past year's known matches as they are entered, says whether the year is
 *              complete, partial or has a problem, and lines the matches up into strands.
 * Author:      Alex
 * @packageDocumentation
 */
/** What's known about a past year. Partial years still count when avoiding repeats. */
export type PastYearCheck =
  | { state: 'complete'; message: string }
  | { state: 'partial'; message: string; known: number }
  | { state: 'error'; message: string; repeatedRecipients: string[] };
/**
 * Checks a past year's people and known matches while they're being entered.
 *
 * @param people - Everyone who took part, by member id.
 * @param gives - Who each person gave to, by member id.
 * @returns Complete when the matches form one circle through everyone, partial when some are
 * missing or they form separate circles, or an error that has to be fixed before saving.
 */
export function checkPastYear(
  people: { id: string; name: string }[],
  gives: Record<string, string | undefined>,
): PastYearCheck {
  const ids = new Set(people.map((p) => p.id));
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? 'Someone';
  if (people.length < 2)
    return { state: 'error', message: 'Pick at least two people.', repeatedRecipients: [] };
  const known = people.filter((p) => gives[p.id] && ids.has(gives[p.id]!));
  if (known.some((p) => gives[p.id] === p.id))
    return { state: 'error', message: 'Nobody can give to themselves.', repeatedRecipients: [] };
  const counts = new Map<string, number>();
  known.forEach((p) => counts.set(gives[p.id]!, (counts.get(gives[p.id]!) ?? 0) + 1));
  const repeated = [...counts].filter(([, n]) => n > 1).map(([id]) => id);
  if (repeated.length) {
    const names = repeated.map(name).join(' and ');
    return {
      state: 'error',
      message: `${names} ${repeated.length > 1 ? 'are' : 'is'} chosen as a recipient more than once.`,
      repeatedRecipients: repeated,
    };
  }
  if (!known.length)
    return { state: 'partial', message: 'Add at least one known match.', known: 0 };
  if (known.length < people.length)
    return {
      state: 'partial',
      known: known.length,
      message: `Partial: ${known.length} of ${people.length} matches known. Known matches still count when avoiding repeats.`,
    };
  const circles = strands(
    people.map((p) => p.id),
    gives,
  ).length;
  return circles === 1
    ? { state: 'complete', message: `Complete: one circle of ${people.length} people.` }
    : {
        state: 'partial',
        known: known.length,
        message: `Partial: all ${people.length} matches known, in ${circles} separate circles. They still count when avoiding repeats.`,
      };
}
/** People in giving order. A closed strand ends with someone who gives to the first person. */
export type Strand = { ids: string[]; closed: boolean };
/**
 * Lines people up so each one gives to the next. Someone with no known match is a strand of one.
 * Nobody may receive twice.
 */
export function strands(ids: string[], gives: Record<string, string | undefined>): Strand[] {
  const known = new Set(ids),
    seen = new Set<string>(),
    result: Strand[] = [];
  const next = (id: string) => (known.has(gives[id] ?? '') ? gives[id]! : null);
  const receivers = new Set(ids.map(next));
  // start with people nobody gives to, so anyone left over is part of a closed circle
  for (const start of [...ids.filter((id) => !receivers.has(id)), ...ids]) {
    if (seen.has(start)) continue;
    const strand: string[] = [];
    let cursor: string | null = start;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      strand.push(cursor);
      cursor = next(cursor);
    }
    result.push({ ids: strand, closed: cursor === start });
  }
  return result;
}
