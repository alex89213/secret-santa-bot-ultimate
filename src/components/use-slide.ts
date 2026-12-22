/**
 * Description:  React hook that slides list items to their new places after the order changes.
 * Author:       Alex
 * Dependencies: react
 * @packageDocumentation
 */
'use client';
import { useLayoutEffect, useRef } from 'react';
/**
 * Slides list items to their new places when their order changes.
 *
 * @returns A ref for the list, whose items each need a unique `data-slide` attribute.
 */
export function useSlide<T extends HTMLElement>() {
  const list = useRef<T>(null),
    tops = useRef(new Map<string, number>());
  // runs after every render, since any of them can move an item
  useLayoutEffect(() => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[data-slide]') ?? [])];
    const before = tops.current;
    // offsetTop ignores scrolling and slides already in progress
    tops.current = new Map(items.map((item) => [item.dataset.slide!, item.offsetTop]));
    for (const item of items) {
      const from = (before.get(item.dataset.slide!) ?? item.offsetTop) - item.offsetTop;
      if (from)
        item.animate([{ translate: `0 ${from}px` }, { translate: '0 0' }], {
          duration: 320,
          easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)',
        });
    }
  });
  return list;
}
