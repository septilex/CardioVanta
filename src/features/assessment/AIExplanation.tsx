"use client";
import { useEffect, useRef, useState } from 'react';
import type { PredictResponse } from '../../types';
import { aiEnabled, explainResult, type AIResponse } from '../../lib/aiExplanation';

export default function AIExplanation({ result }: { result: PredictResponse }) {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [content, setContent] = useState<AIResponse | null>(null);
  const active = useRef<AbortController | null>(null);
  // A new result starts from a clean slate. Resetting while rendering (rather than in an effect) avoids a
  // second render pass: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [shownFor, setShownFor] = useState(result);
  if (shownFor !== result) {
    setShownFor(result);
    setContent(null); setError(false); setLoading(false); setEnabled(false);
  }
  useEffect(() => {
    const c = new AbortController();
    aiEnabled(c.signal).then(v => { if (!c.signal.aborted) setEnabled(v && Boolean(result.explanation_token)); }).catch(() => {});
    return () => { c.abort(); active.current?.abort(); active.current = null; };
  }, [result]);
  async function explain() {
    if (active.current) return;
    const c = new AbortController(); active.current = c;
    setLoading(true); setError(false);
    const timer = setTimeout(() => c.abort(), 30000);
    try {
      const value = await explainResult(result, c.signal);
      if (active.current === c && !c.signal.aborted) setContent(value);
    } catch { if (active.current === c) setError(true); }
    finally { clearTimeout(timer); if (active.current === c) { active.current = null; setLoading(false); } }
  }
  return (
    <section className="ax-ai" aria-label="AI explanation">
      <div className="ax-ai-head">
        <h3>AI-generated educational explanation</h3>
        <span className={enabled ? "cv-tag cv-tag--conditional" : "cv-tag cv-tag--planned"}>{enabled ? "Optional" : "Off on this deployment"}</span>
      </div>
      <p className="cv-fine">
        Optional: sends your model probability and feature contribution directions to OpenAI. These are sensitive health
        information. No raw clinical values or identifiers are sent. Not a diagnosis or a substitute for professional
        medical advice.
      </p>
      {!enabled && <p className="cv-fine">AI explanations are currently unavailable.</p>}
      {!content && (
        <button type="button" className="cv-btn cv-btn--secondary cv-btn--sm" disabled={!enabled || loading} onClick={explain}>
          {error ? "Retry AI explanation" : "Explain my results in simple language"}
        </button>
      )}
      {loading && <p role="status">Generating explanation…</p>}
      {error && (
        <p role="alert" className="cv-field-error">
          AI explanation failed. Your original prediction is unchanged. You can retry transient failures within three total
          attempts; generate a new prediction if this result has expired or used all attempts.
        </p>
      )}
      {content && (
        <div className="ax-ai-body">
          <p>{content.summary}</p>
          <p>{content.prediction_interpretation}</p>
          <ul>
            {content.contributing_factors.map((f) => (
              <li key={f.feature_name}>
                {f.feature_name} ({f.contribution_direction}): {f.plain_language_explanation}
              </li>
            ))}
          </ul>
          <h4>Limitations</h4>
          <ul>
            {content.limitations.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
          <p>{content.recommended_next_step}</p>
          <p className="cv-fine">{content.disclaimer}</p>
          <small className="cv-fine">{content.prompt_version}</small>
        </div>
      )}
    </section>
  );
}
