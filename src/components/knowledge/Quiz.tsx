"use client";

import { useState } from "react";
import type { QuizContent } from "../../content/knowledge/types";
import { Passage } from "./Passage";

/** One question. Any answer can be tried; the feedback explains the right one. */
export function Quiz({ quiz }: { quiz: QuizContent }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const correct = chosen === quiz.answer;
  return (
    <section className="kc-card kc-quiz" aria-labelledby="quiz">
      <h2 id="quiz">Check yourself</h2>
      <p id="quiz-question" className="kc-quiz-question">{quiz.question}</p>
      <div role="group" aria-labelledby="quiz-question" className="kc-seg">
        {quiz.options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-pressed={chosen === i}
            data-result={chosen === i ? (correct ? "right" : "wrong") : undefined}
            onClick={() => setChosen(i)}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="kc-quiz-feedback" aria-live="polite">
        {chosen !== null && <Passage content={correct ? quiz.right : quiz.wrong} />}
      </div>
    </section>
  );
}
