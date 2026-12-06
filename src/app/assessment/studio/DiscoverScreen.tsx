/**
 * Screen 1, Discover: what the assessment does, what it is not, and how to begin.
 *
 * The heart is a static illustration and is captioned as one. The interactive 3D heart is planned separately; this
 * screen never presents the image as a model or as anyone's anatomy.
 */
import Image from "next/image";
import { SPECIALIST_COUNT, STAGES } from "./fields";

export function DiscoverScreen({ onBegin, onExploreSample }: { onBegin: () => void; onExploreSample: () => void }) {
  return (
    <section className="st-discover" aria-labelledby="st-discover-title">
      <div className="st-discover-copy">
        <p className="st-kicker st-rise" style={{ "--i": 0 } as React.CSSProperties}>
          CardioVanta Assessment Studio
        </p>
        <h1 id="st-discover-title" className="st-discover-title st-rise" style={{ "--i": 1 } as React.CSSProperties}>
          Your heart is extraordinary. <span>Understanding it should be simple.</span>
        </h1>
        <p className="st-discover-lede st-rise" style={{ "--i": 2 } as React.CSSProperties}>
          Answer 13 clinical measurements in four short stages. CardioVanta&apos;s research model returns a calibrated
          estimate of the probability that significant obstructive coronary artery disease is present, and shows which
          measurements moved that estimate.
        </p>

        <ol className="st-discover-stages st-rise" style={{ "--i": 3 } as React.CSSProperties} aria-label="What you will answer">
          {STAGES.map((stage) => (
            <li key={stage.id}>
              <span className="st-discover-num" aria-hidden="true">
                {stage.num}
              </span>
              <span>
                <strong>{stage.title}</strong>
                <span className="st-discover-count">
                  {stage.fieldKeys.length} {stage.fieldKeys.length === 1 ? "measurement" : "measurements"}
                </span>
              </span>
            </li>
          ))}
        </ol>

        <div className="st-notice st-rise" style={{ "--i": 4 } as React.CSSProperties} role="note" aria-label="Before you begin">
          <p>
            <strong>Research and educational prototype.</strong> This is not a clinical diagnosis. The model is not
            clinically validated, is not a medical device, and must not be used for treatment or emergency decisions.
          </p>
          <p className="st-notice-warn">
            <strong>Do not enter real patient information.</strong> Use illustrative values only.
          </p>
          <p className="st-notice-fine">
            {SPECIALIST_COUNT} of the 13 inputs come from specialist tests (an exercise ECG, coronary fluoroscopy and a
            thallium scan). Every value is entered by you; none is filled in or guessed.
          </p>
        </div>

        <div className="st-discover-actions st-rise" style={{ "--i": 5 } as React.CSSProperties}>
          <button type="button" className="st-btn st-btn--primary st-btn--lg" onClick={onBegin}>
            Begin Assessment
            <span aria-hidden="true">→</span>
          </button>
          <span className="st-discover-meta">4 stages · review before anything is sent</span>
        </div>

        <div className="st-discover-sample st-rise" style={{ "--i": 6 } as React.CSSProperties}>
          <button type="button" className="st-btn st-btn--secondary" onClick={onExploreSample}>
            Explore with Sample Data
          </button>
          <p>
            Opens the studio filled with one synthetic profile that describes no real person, clearly marked as sample
            data throughout. Begin Assessment always starts empty.
          </p>
        </div>
      </div>

      <figure className="st-discover-visual" aria-label="Heart illustration">
        <div className="st-lens" aria-hidden="true">
          <span className="st-lens-ring st-lens-ring--1" />
          <span className="st-lens-ring st-lens-ring--2" />
          <span className="st-lens-ring st-lens-ring--3" />
          <span className="st-lens-grid" />
        </div>
        <Image
          src="/images/loader-heart.webp"
          alt="Illustration of a human heart"
          width={380}
          height={430}
          priority
          className="st-discover-heart"
        />
        <figcaption>Illustration only. Not a 3D model, a scan or any person&apos;s heart.</figcaption>
      </figure>
    </section>
  );
}
