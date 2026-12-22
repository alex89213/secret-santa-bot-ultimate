/**
 * Description:  Discord profile pictures, alone or next to the person's name. Shows the first
 *               letter of the name for anyone without a picture.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/avatar.ts
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import type { Face } from '@/domain/types';
import { avatarUrl } from '@/domain/avatar';
/** Shows a person's picture. Always place it next to their name, since it has no text of its own. */
export function Avatar({ person, size }: { person: Face; size?: 'medium' | 'large' }) {
  // remembers which picture failed, so a new one still gets a try
  const [failed, setFailed] = useState<string | null>(null);
  const { avatar, display_name: name } = person;
  return (
    <span className={`avatar ${size ?? ''}`} aria-hidden="true">
      {avatar && avatar !== failed ? (
        // discord already serves these small and cached, so next/image has nothing to add
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl(avatar, size ? 128 : 64)}
          alt=""
          decoding="async"
          onError={() => setFailed(avatar)}
          ref={(img) => {
            // a picture can fail before the page is interactive, which onError misses
            if (img?.complete && !img.naturalWidth) setFailed(avatar);
          }}
        />
      ) : (
        [...name][0]?.toUpperCase()
      )}
    </span>
  );
}
/** Shows a person's picture followed by their name. */
export function Person({ person }: { person: Face }) {
  return (
    <span className="person">
      <Avatar person={person} />
      <span className="name">{person.display_name}</span>
    </span>
  );
}
