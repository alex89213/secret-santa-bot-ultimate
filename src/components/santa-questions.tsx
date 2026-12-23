/**
 * Description:  Open questions from the person's Secret Santa, each with a place to answer.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { SantaQuestion } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
/** Shows the questions waiting for the signed-in person. Nothing here says who asked. */
export function SantaQuestions({ questions }: { questions: SantaQuestion[] }) {
  const [sent, setSent] = useState(false);
  if (!questions.length)
    return sent ? (
      <p role="status" className="notice success">
        Your Santa has your answer.
      </p>
    ) : null;
  return (
    <section className="card santa-asks">
      <h2 className="section-title">
        Your Santa has {questions.length === 1 ? 'a question' : `${questions.length} questions`}
      </h2>
      {questions.map((q) => (
        <Question key={q.id} question={q} onSent={() => setSent(true)} />
      ))}
      <p className="meta">You won’t see who asked, and only they see your answer.</p>
    </section>
  );
}
/** Shows one question with a box for the answer. A question can only be answered once. */
function Question({ question: q, onSent }: { question: SantaQuestion; onSent: () => void }) {
  const router = useRouter(),
    action = useAction(),
    [answer, setAnswer] = useState('');
  return (
    <form
      onSubmit={async (ev) => {
        ev.preventDefault();
        const saved = await action.run(
          () => api('question_answer', { question_id: q.id, answer }),
          '',
        );
        if (saved) onSent();
        // also after an error, since the question may have been answered in another tab already
        router.refresh();
      }}
    >
      <label className="field">
        <span>{q.question}</span>
        <span className="hint">{q.exchange_name}</span>
        <span className="quick-add">
          <input
            required
            maxLength={500}
            value={answer}
            onChange={(ev) => setAnswer(ev.target.value)}
          />
          <button className="btn primary" disabled={action.busy}>
            {action.busy ? 'Sending…' : 'Send answer'}
          </button>
        </span>
      </label>
      <Feedback error={action.error} />
    </form>
  );
}
