/**
 * Description:  Waiting helper for animations that run from code instead of css.
 * Author:       Alex
 */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
