/**
 * Description:  Small helpers for animations that run from code instead of css.
 * Author:       Alex
 */
/** Returns true for people who asked their device for less motion. */
export const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
