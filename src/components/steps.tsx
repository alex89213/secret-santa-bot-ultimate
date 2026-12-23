/**
 * Description:  Bar that shows how far along an exchange is.
 * Author:       Alex
 * Dependencies: domain/progress.ts
 * @packageDocumentation
 */
import { STEPS } from '@/domain/progress';
/** Shows an exchange's steps, given how many are finished. */
export function Steps({ done }: { done: number }) {
  return (
    <ol className="steps" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li
          key={label}
          className={i < done ? 'done' : i === done ? 'now' : undefined}
          aria-current={i === done ? 'step' : undefined}
        >
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
