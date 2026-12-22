/**
 * Description: Shows the error or success message from an action.
 * Author:      Alex
 * @packageDocumentation
 */
/** Shows an action's message. The empty region stays on the page so screen readers announce it. */
export function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <div aria-live="polite">
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {success && <p className="notice success">{success}</p>}
    </div>
  );
}
