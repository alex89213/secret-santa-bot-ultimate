/**
 * Description:  Discord profile pictures and server icons, alone or next to a name. Shows the first
 *               letter of the name when there's no picture.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/avatar.ts
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import type { Face, ServerFace } from '@/domain/types';
import { avatarUrl } from '@/domain/avatar';
/**
 * Shows a picture from Discord, or the first letter of the name without one. Always place it next
 * to the name, since it has no text of its own.
 */
function Picture({
  path,
  name,
  className,
  pixels = 64,
}: {
  path: string | null;
  name: string;
  className: string;
  pixels?: 64 | 128;
}) {
  // remembers which picture failed, so a new one still gets a try
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={className} aria-hidden="true">
      {path && path !== failed ? (
        // discord already serves these small and cached, so next/image has nothing to add
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl(path, pixels)}
          alt=""
          decoding="async"
          onError={() => setFailed(path)}
          ref={(img) => {
            // a picture can fail before the page is interactive, which onError misses
            if (img?.complete && !img.naturalWidth) setFailed(path);
          }}
        />
      ) : (
        [...name][0]?.toUpperCase()
      )}
    </span>
  );
}
/** Shows a person's picture. */
export function Avatar({ person, size }: { person: Face; size?: 'medium' | 'large' }) {
  return (
    <Picture
      path={person.avatar}
      name={person.display_name}
      className={`avatar ${size ?? ''}`}
      pixels={size ? 128 : 64}
    />
  );
}
/** Shows a server's icon, with corners like Discord's. */
export function ServerIcon({ server, size }: { server: ServerFace; size?: 'small' | 'large' }) {
  return (
    <Picture
      path={server.icon}
      name={server.name}
      className={`avatar server ${size ?? ''}`}
      pixels={size === 'large' ? 128 : 64}
    />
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
