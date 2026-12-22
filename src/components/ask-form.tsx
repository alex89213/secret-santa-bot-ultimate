/**
 * Description:  Asks the recipient a question without saying who's asking, and lists the ones
 *               already asked with their answers.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { QUESTION_LIMITS, type AskedQuestion } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
const IDEAS = [
  'Any sizes or colors I should know?',
  'Something useful or something fun?',
  'What would you never buy yourself?',
];
/** The choice for writing a question instead of picking one of the ideas. */
const OWN = 'own';
/**
 * Shows a giver's questions with their answers, and a form for asking another one. The form is
 * replaced by a note once too many questions are waiting or have been asked.
 */
export function AskForm({
  name,
  questions,
  exchangeId,
  running,
}: {
  name: string;
  questions: AskedQuestion[];
  exchangeId: string;
  /** False once the exchange is done, which only leaves the answers to read. */
  running: boolean;
}) {
  const router = useRouter(),
    action = useAction();
  const ideas = IDEAS.filter((idea) => !questions.some((q) => q.question === idea));
  const [choice, setChoice] = useState(ideas[0] ?? OWN),
    [own, setOwn] = useState('');
  // an idea leaves the list once it's asked, so move on to the next one
  const picked = choice === OWN || ideas.includes(choice) ? choice : (ideas[0] ?? OWN);
  const waiting = questions.filter((q) => !q.answer).length;
  const full = questions.length >= QUESTION_LIMITS.total;
  return (
    <div className="letter-scroll" tabIndex={0} role="region" aria-label="Questions">
      {questions.length > 0 && (
        <ul className="replies">
          {questions.map((q) => (
            <li key={q.id} className="reply">
              <span>{q.question}</span>
              {q.answer ? <b>{q.answer}</b> : <i>Waiting for an answer</i>}
            </li>
          ))}
        </ul>
      )}
      {!running ? (
        !questions.length && <p className="ask-note">This exchange is done.</p>
      ) : full || waiting >= QUESTION_LIMITS.waiting ? (
        <p className="ask-note">
          {full
            ? `That’s all ${QUESTION_LIMITS.total} questions for this exchange.`
            : `You can ask more once ${name} answers one of these.`}
        </p>
      ) : (
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            const sent = await action.run(
              () =>
                api<{ delivered: boolean }>('question_ask', {
                  exchange_id: exchangeId,
                  question: picked === OWN ? own : picked,
                }),
              '',
            );
            if (!sent) return;
            setOwn('');
            action.tell(
              sent.delivered
                ? 'Sent. The answer shows up right here.'
                : `The bot couldn’t DM ${name}, but the question is waiting on their wishlist page.`,
            );
            router.refresh();
          }}
        >
          <p className="ask-note">The bot sends {name} a DM that doesn’t say who’s asking.</p>
          <fieldset>
            <legend className="sr-only">Question to ask</legend>
            {[...ideas, OWN].map((idea) => (
              <label key={idea}>
                <input
                  type="radio"
                  name="question"
                  checked={picked === idea}
                  onChange={() => setChoice(idea)}
                />
                {idea === OWN ? 'Write my own question' : idea}
              </label>
            ))}
          </fieldset>
          {picked === OWN && (
            <label className="own-question">
              <span>Your question</span>
              <input
                value={own}
                maxLength={200}
                required
                onChange={(ev) => setOwn(ev.target.value)}
              />
              <small>Leave out anything that gives you away.</small>
            </label>
          )}
          <div className="send">
            <button className="ink-btn filled" disabled={action.busy}>
              {action.busy ? 'Sending…' : `Ask ${name} secretly`}
            </button>
          </div>
        </form>
      )}
      <Feedback {...action} />
    </div>
  );
}
