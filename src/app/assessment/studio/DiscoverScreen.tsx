/**
 * Screen 1, Introduction, in two zones. Zone one is a two-column editorial hero: copy and actions on the left, the
 * anatomical heart with restrained decoration on the right. Zone two is the full-width assessment journey, with the
 * prototype notice directly beneath it.
 *
 * Action order: Begin Guided Assessment (primary, recommended for first-time users), Run Demo Prediction (secondary),
 * Research / Advanced Assessment (text link) and Start Blank Assessment (discreet). The assessment opens with the synthetic demo values in all 13
 * fields; only Start Blank Assessment clears them. Both modes lead to the same review and the same request.
 *
 * The heart is a transparent anatomical illustration with a slow CSS-only animation (see studio.css), with a visible
 * caption stating that it is an illustration and not patient imaging. It is never presented as a 3D model or as anyone's anatomy.
 */
import localFont from "next/font/local";
import Image from "next/image";
import { ArrowRight, BookOpen, FileText, Info, Layers, Play } from "lucide-react";
import { FEATURE_ORDER } from "../../../types/generated-features";
import { STAGES } from "./fields";

// The hero headline's serif. Bundled locally with the other site fonts; used only on this screen.
const heroSerif = localFont({
  src: "../../../../public/fonts/SourceSerif4-Bold.woff2",
  weight: "700",
  style: "normal",
  display: "swap",
  variable: "--st-font-hero",
});

interface Props {
  /** Send the preloaded synthetic demo values through the prediction flow and show the result. */
  onRunDemo: () => void;
  /** Open Guided Assessment with the demo values in the fields. */
  onBegin: () => void;
  /** Open Research / Advanced Assessment with the demo values in the fields. */
  onAdvanced: () => void;
  /** Clear every demo value and open an empty Guided Assessment. */
  onBlank: () => void;
}

export function DiscoverScreen({ onRunDemo, onBegin, onAdvanced, onBlank }: Props) {
  return (
    <section className={`st-discover ${heroSerif.variable}`} aria-labelledby="st-discover-title">
      {/* Zone one: the hero. Copy and actions on the left, the anatomical heart on the right. */}
      <div className="st-hero">
        <div className="st-discover-copy">
          <p className="st-kicker">
            CardioVanta Assessment Studio
            <span className="st-kicker-rule" aria-hidden="true" />
          </p>
          <h1 id="st-discover-title" className="st-discover-title">
            <span>Your heart is extraordinary.</span> <span>Understanding it should be simple.</span>
          </h1>
          <p className="st-discover-lede">
            CardioVanta&apos;s research model estimates the probability of existing significant obstructive coronary artery
            disease (CAD) from 13 structured measurements. Explore how the model works through a guided or advanced
            assessment.
          </p>

          <div className="st-intro-main">
            <button
              type="button"
              className="st-btn st-btn--primary st-btn--hero"
              onClick={onBegin}
              aria-describedby="st-intro-recommend"
            >
              <BookOpen className="st-btn-icon st-btn-icon--book" aria-hidden="true" strokeWidth={1.75} />
              Begin Guided Assessment
              <ArrowRight className="st-btn-arrow" aria-hidden="true" strokeWidth={1.75} />
            </button>
            <button type="button" className="st-btn st-btn--secondary st-btn--hero" onClick={onRunDemo}>
              <Play className="st-btn-icon" aria-hidden="true" strokeWidth={1.75} />
              Run Demo Prediction
              <ArrowRight className="st-btn-arrow" aria-hidden="true" strokeWidth={1.75} />
            </button>
          </div>
          <p id="st-intro-recommend" className="st-intro-note">
            <span className="st-mode-badge">Recommended</span>{" "}
            <span>
              Start here if this is your first time: Guided Assessment asks one question at a time. Both open with the
              synthetic demo values.
            </span>
          </p>

          <div className="st-intro-more">
            <p>
              Have all 13 measurements?{" "}
              <button type="button" className="st-link-btn st-link-btn--icon" onClick={onAdvanced}>
                Research / Advanced Assessment
                <ArrowRight aria-hidden="true" strokeWidth={1.75} />
              </button>
            </p>
            <span className="st-intro-sep" aria-hidden="true" />
            <button type="button" className="st-text-btn" onClick={onBlank}>
              <FileText aria-hidden="true" strokeWidth={1.75} />
              Start Blank Assessment
            </button>
          </div>
          <p className="st-mode-fine sr-only">
            Both use the same research model and need all 13 valid measurements before anything is sent. Switching keeps
            what you have entered.
          </p>

        </div>

        <figure className="st-discover-visual" aria-label="Anatomical heart illustration">
          {/* Decoration only: blush bands, a dotted arc and a faint, static, unscaled waveform ornament (no axes, values or
              motion, so it cannot read as a live trace). Hidden from assistive technology. */}
          <div className="st-hero-decor" aria-hidden="true">
            <span className="st-hero-band st-hero-band--1" />
            <span className="st-hero-band st-hero-band--2" />
            <span className="st-hero-arc" />
            <svg className="st-hero-ecg" viewBox="0 0 170 76" fill="none">
              <defs>
                <linearGradient id="st-ecg-fade" x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" stopColor="currentColor" stopOpacity="0" />
                  <stop offset="0.35" stopColor="currentColor" stopOpacity="0.85" />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0.35" />
                </linearGradient>
              </defs>
              <path
                d="M0 43H56L62 37L68 43H76L84 8L93 70L100 30L105 43H112L118 36L124 43H170"
                stroke="url(#st-ecg-fade)"
                strokeWidth="1.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          </div>
          {/* Three wrappers, so the transforms never fight: float (position), pulse (scale), and a soft ground shadow. */}
          <div className="st-heart">
            <span className="st-heart-shadow" aria-hidden="true" />
            <div className="st-heart-float">
              <div className="st-heart-pulse">
                <Image
                  src="/images/cardiovanta-anatomical-heart.png"
                  alt="Anatomical illustration of a human heart in three-quarter view, showing the great vessels at the top and the coronary arteries across its surface"
                  width={1305}
                  height={1206}
                  priority
                  sizes="(min-width: 64rem) 46vw, 90vw"
                  className="st-discover-heart"
                />
              </div>
            </div>
          </div>
          <figcaption className="st-heart-caption">Anatomical illustration · Not patient imaging.</figcaption>
        </figure>
      </div>

      {/* Zone two: the full-width assessment workflow, with the prototype notice directly beneath it. */}
      <div className="st-discover-flow">
        <section className="st-journey-card" aria-labelledby="st-journey-title">
          <div className="st-journey-head">
            <h2 id="st-journey-title">
              <Layers aria-hidden="true" strokeWidth={1.5} />
              Assessment Journey
            </h2>
            <p className="st-journey-meta">
              {FEATURE_ORDER.length} Measurements <span aria-hidden="true">·</span> {STAGES.length} Stages
            </p>
          </div>
          <ol className="st-journey" aria-label="What you will answer">
            {STAGES.map((stage) => (
              <li key={stage.id}>
                <span className="st-journey-num" aria-hidden="true">
                  {stage.num}
                </span>
                <span className="st-journey-name">{stage.title}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="st-discover-fine" role="note" aria-label="Before you begin">
          <Info className="st-discover-fine-icon" aria-hidden="true" strokeWidth={1.75} />
          <p>
            <span>
              <strong>Educational and research prototype.</strong> Not clinically validated or a medical diagnosis.
            </span>{" "}
            <span>Do not enter real patient information. The demonstration values are synthetic.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
