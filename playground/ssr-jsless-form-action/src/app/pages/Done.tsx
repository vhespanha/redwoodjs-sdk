import { readLastAnswer } from "../answerState";

export function Done() {
  return (
    <main>
      <h1>Done</h1>
      <p id="done-result">{readLastAnswer()}</p>
    </main>
  );
}
