/**
 * Description:  Keeps showing what it was first given, so something random doesn't change while the
 *               page is open.
 * Author:       Alex
 * Dependencies: react
 * @packageDocumentation
 */
'use client';
import { useState, type ReactNode } from 'react';
/** Ignores new children when the page's data refreshes. Change its `key` to start over. */
export function KeepFirst({ children }: { children: ReactNode }) {
  const [first] = useState(children);
  return first;
}
