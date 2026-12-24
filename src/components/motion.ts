/**
 * Description: Saves the site's animation preference, and has a waiting helper for animations that
 *              run from code instead of css.
 * Author:      Alex
 * @packageDocumentation
 */
export type MotionPreference = 'system' | 'on' | 'off';
const KEY = 'ssbu-motion';
export const MOTION_CHANGE = 'ssbu-motion-change';
/** Turns a saved value into a preference. Anything unknown follows the device. */
export function motionPreference(value: string | null | undefined): MotionPreference {
  return value === 'on' || value === 'off' ? value : 'system';
}
/** Runs before the page is painted, so a saved choice doesn't flash the wrong animations. */
export const MOTION_INIT = `try {
  const value = localStorage.getItem('${KEY}');
  document.documentElement.dataset.motion = value === 'on' || value === 'off' ? value : 'system';
} catch {}`;
/** Reads the preference applied to this page, or follows the device by default. */
export function currentMotion(): MotionPreference {
  return typeof document === 'undefined'
    ? 'system'
    : motionPreference(document.documentElement.dataset.motion);
}
/** Saves the choice on this browser, and updates animations on the current page immediately. */
export function setMotion(preference: MotionPreference, save = true) {
  document.documentElement.dataset.motion = preference;
  if (save) {
    try {
      localStorage.setItem(KEY, preference);
    } catch {
      // a browser that blocks storage still honors the choice until the page is closed
    }
  }
  window.dispatchEvent(new Event(MOTION_CHANGE));
}
/** Follows a choice made in another tab without writing it back. */
export function syncMotion(event: StorageEvent) {
  if (event.key === KEY || event.key === null) setMotion(motionPreference(event.newValue), false);
}
/** Checks the site's choice first, then the device's preference if the site follows it. */
export function reducedMotion(): boolean {
  const choice = currentMotion();
  return (
    choice === 'off' ||
    (choice === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}
/** Waits for an animation, unless the site is set to reduce motion. */
export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, reducedMotion() ? 0 : ms));
