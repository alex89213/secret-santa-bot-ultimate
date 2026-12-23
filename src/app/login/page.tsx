/**
 * Description:  Sign-in page with the corner artwork and falling snow.
 * Author:       Alex
 * Dependencies: server/env.ts, domain/return-path.ts, components/decor.tsx, components/random.ts,
 *               components/light-string.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
import { configured } from '@/server/env';
import { returnPath } from '@/domain/return-path';
import { CornerArt } from '@/components/decor';
import { LightString } from '@/components/light-string';
import { newSeed } from '@/components/random';
import { Snowfall } from '@/components/snowfall';
export const dynamic = 'force-dynamic';
const ERRORS: Record<string, string> = {
  configuration:
    'This site isn’t connected to its database yet. The operator needs to finish setup.',
  callback: 'Discord sign-in couldn’t be verified. Try again.',
};
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const back = returnPath(next);
  const ready = configured();
  return (
    <main id="main" className="standalone">
      <LightString seed={newSeed()} />
      <Snowfall />
      <CornerArt />
      <div className="content">
        <h1>Secret Santa</h1>
        <p>Draw names, share wishlists, and get your match by Discord DM.</p>
        {error && (
          <p role="alert" className="notice error">
            {ERRORS[error] ?? 'Discord sign-in is unavailable right now. Try again.'}
          </p>
        )}
        {ready ? (
          <a
            className="btn primary big"
            href={back ? `/auth/login?next=${encodeURIComponent(back)}` : '/auth/login'}
          >
            Sign in with Discord
          </a>
        ) : (
          <p className="notice">Sign-in opens once the operator connects the database.</p>
        )}
      </div>
    </main>
  );
}
