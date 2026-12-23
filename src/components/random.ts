/**
 * Description: Random numbers that can be repeated from a seed, so the server and the browser draw
 *              the same decorations.
 * Author:      Alex
 * @packageDocumentation
 */
/** Returns a repeatable random number function, each call giving a number from 0 up to 1. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
/** Picks a new seed. Call it on the server, so the browser draws what it was sent. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);
/** Gets a seed from an id, so one exchange always looks the same. */
export const seedFromId = (id: string) => Number.parseInt(id.replaceAll('-', '').slice(0, 8), 16);
