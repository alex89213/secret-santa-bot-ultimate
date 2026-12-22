/**
 * Description: Waiting helper for animations that run from code instead of css.
 * Author:      Alex
 * @packageDocumentation
 */
/** Waits a number of milliseconds. */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
