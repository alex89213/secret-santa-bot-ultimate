/**
 * Description: Waiting helper for animations that run from code instead of css.
 * Author:      Alex
 * @packageDocumentation
 */
/** Checks the device's motion preference at the start of an animation. */
export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Waits for an animation, unless the device asks for less motion. */
export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, reducedMotion() ? 0 : ms));
