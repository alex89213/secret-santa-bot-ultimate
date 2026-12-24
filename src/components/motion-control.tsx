/**
 * Description:  Footer with a site-wide choice for animations, saved in the current browser.
 * Author:       Alex
 * Dependencies: react, components/motion.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { currentMotion, motionPreference, MOTION_CHANGE, setMotion, syncMotion } from './motion';
/** Updates the control whenever the applied preference changes. */
function subscribe(callback: () => void) {
  window.addEventListener(MOTION_CHANGE, callback);
  return () => window.removeEventListener(MOTION_CHANGE, callback);
}
/** Lets the site's animations follow the device or override its setting in either direction. */
export function MotionControl() {
  const preference = useSyncExternalStore(subscribe, currentMotion, () => 'system');
  useEffect(() => {
    window.addEventListener('storage', syncMotion);
    return () => window.removeEventListener('storage', syncMotion);
  }, []);
  return (
    <footer className="site-footer">
      <label htmlFor="site-motion">Animations</label>
      <select
        id="site-motion"
        value={preference}
        onChange={(e) => setMotion(motionPreference(e.target.value))}
      >
        <option value="system">Use device setting</option>
        <option value="on">On</option>
        <option value="off">Reduced motion</option>
      </select>
    </footer>
  );
}
