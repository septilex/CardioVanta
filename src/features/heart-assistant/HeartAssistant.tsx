"use client";

import { ArrowRight, Ellipsis, ExternalLink, Heart, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { NAV_LATERAL } from "../../lib/motion";
import { suggestionsFor } from "./content/suggestions";
import { nextBubble } from "./engine/next";
import type { Bubble as BubbleContent } from "./engine/state";
import { dispatch, getSnapshot, useAssistant } from "./store";
import { useAssistantContext } from "./useAssistantContext";
import { Chat } from "../heart-chat/Chat";
import "./heart-assistant.css";

const BUBBLE_MS = 12_000;

const openPanel = () => dispatch({ type: "panel", open: true });
const closePanel = () => dispatch({ type: "panel", open: false });
/** Once a second: says the next best thing, if there is one. */
function speak() {
  // The full chat is the assistant itself, so the helper stays away there.
  if (getSnapshot().visit.page === "chat") return;
  const next = nextBubble(getSnapshot(), Date.now());
  if (next) dispatch({ type: "bubble-show", ...next });
}
const showAgain = () => dispatch({ type: "mode", mode: getSnapshot().modeBeforeHidden });

/** A link to a suggestion. From the Assessment it opens a new tab: leaving the page would clear the visitor's entries. */
function Destination({ href, className, onFollow, children }: { href: string; className: string; onFollow(): void; children: ReactNode }) {
  const keepsPage = useAssistant((s) => s.visit.page === "assessment" || s.visit.page === "results");
  return keepsPage ? (
    <a href={href} target="_blank" rel="noopener" className={className} onClick={onFollow}>
      {children}
      <ExternalLink aria-hidden="true" size={15} />
      <span className="ha-sr">(opens in a new tab)</span>
    </a>
  ) : (
    <Link href={href} transitionTypes={[NAV_LATERAL]} className={className} onClick={onFollow}>
      {children}
      <ArrowRight aria-hidden="true" size={15} />
    </Link>
  );
}

function Bubble({ bubble }: { bubble: BubbleContent }) {
  const away = useAssistant((s) => s.hiddenSince !== null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = away || hovered || focused;

  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dispatch({ type: "bubble-end", how: "expired" }), BUBBLE_MS);
    return () => window.clearTimeout(timer);
  }, [held, bubble]);

  const { action } = bubble;
  const used = () => dispatch({ type: "bubble-end", how: "used" });
  const dismiss = () => dispatch({ type: "bubble-end", how: "dismissed" });
  return (
    <div
      className="ha-bubble"
      data-rule={bubble.rule}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <p>{bubble.text}</p>
      {!bubble.close && (
        <button type="button" className="ha-x" onClick={dismiss} aria-label="Close this suggestion">
          <X aria-hidden="true" size={16} />
        </button>
      )}
      {(action || bubble.close) && (
        <div className="ha-bubble-actions">
          {action?.href ? (
            <Destination href={action.href} className="ha-act" onFollow={used}>
              {action.label}
            </Destination>
          ) : (
            action && (
              <button
                type="button"
                className="ha-act"
                onClick={() => {
                  used();
                  if (action.opensPanel) openPanel();
                }}
              >
                {action.label}
              </button>
            )
          )}
          {bubble.close && (
            <button type="button" className="ha-later" onClick={dismiss}>
              {bubble.close}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** A native modal dialog: the browser keeps focus inside it and puts it above everything else on the page. */
function Panel({ onClosed }: { onClosed(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const visit = useAssistant((s) => s.visit);
  const quiet = useAssistant((s) => s.mode === "quiet");
  const next = suggestionsFor(visit)[0];

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      onClosed();
    };
  }, [onClosed]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // The page underneath has its own Escape shortcuts; this one closes the panel only.
    e.preventDefault();
    e.stopPropagation();
    closePanel();
  };

  return (
    <dialog
      ref={ref}
      className="ha-panel"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        closePanel();
      }}
      // The dialog has no padding of its own, so a press on the dialog itself is a press outside its content.
      onClick={(e) => e.target === e.currentTarget && closePanel()}
    >
      <div className="ha-panel-body hc-scope">
        <header>
          <span className="ha-face" aria-hidden="true" />
          <div>
            <h2 id={titleId}>Maya</h2>
            <p>Heart guide, not a doctor</p>
          </div>
          <details className="ha-menu" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && e.currentTarget.removeAttribute("open")}>
            <summary aria-label="More options" title="More options">
              <Ellipsis aria-hidden="true" size={20} />
            </summary>
            <div tabIndex={-1}>
              <Destination href="/chat" className="ha-row" onFollow={closePanel}>
                Open the full chat
              </Destination>
              <button type="button" role="switch" aria-checked={quiet} className="ha-row" onClick={() => dispatch({ type: "mode", mode: quiet ? "full" : "quiet" })}>
                Stop pop-up tips
                <span className="ha-switch" aria-hidden="true" />
              </button>
              <button type="button" className="ha-row" onClick={() => dispatch({ type: "mode", mode: "hidden" })}>
                Hide Maya
              </button>
              <p className="ha-note">Maya can&apos;t see your Assessment answers. In Case Studio, Maya can read and change the open case.</p>
            </div>
          </details>
          <button type="button" className="ha-x" onClick={closePanel} aria-label="Close Maya">
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        <Chat
          onCase={visit.page === "case"}
          link={(href, label) => <Destination href={href} className="ha-source" onFollow={closePanel}>{label}</Destination>}
          next={next && <Destination href={next.href} className="ha-source" onFollow={closePanel}>{next.title}</Destination>}
        />
      </div>
    </dialog>
  );
}

export default function HeartAssistant() {
  const mode = useAssistant((s) => s.mode);
  const panelOpen = useAssistant((s) => s.panelOpen);
  const bubble = useAssistant((s) => s.bubble);
  const onExplorer = useAssistant((s) => s.visit.page === "explorer");
  const onChat = useAssistant((s) => s.visit.page === "chat");
  const mascot = useRef<HTMLButtonElement>(null);

  useAssistantContext(speak);

  const focusMascot = useCallback(() => {
    // After the panel is gone; the mascot itself may have just been swapped for the tab.
    window.setTimeout(() => mascot.current?.focus({ preventScroll: true }), 0);
  }, []);

  if (onChat) return null;
  const mood = bubble ? (bubble.rule === "greeting" ? "greeting" : "attentive") : "idle";
  return (
    <aside className="ha" data-dock={onExplorer ? "explorer" : "right"} data-mode={mode} aria-label="Maya">
      <div aria-live="polite">{bubble && <Bubble key={bubble.rule} bubble={bubble} />}</div>
      {mode === "hidden" ? (
        <button ref={mascot} type="button" className="ha-tab" aria-label="Show Maya" title="Show Maya" onClick={showAgain}>
          <Heart aria-hidden="true" size={16} fill="currentColor" />
        </button>
      ) : (
        <button ref={mascot} type="button" className="ha-mascot" data-mood={mood} aria-haspopup="dialog" aria-expanded={panelOpen} aria-label="Ask Maya a question" onClick={openPanel}>
          <span className="ha-figure">
            <picture>
              <source type="image/webp" srcSet="/heart-assistant/hero-160.webp 1x, /heart-assistant/hero-320.webp 2x" />
              <img src="/heart-assistant/hero-160.png" srcSet="/heart-assistant/hero-320.png 2x" width={151} height={160} alt="" draggable={false} />
            </picture>
          </span>
        </button>
      )}
      {panelOpen && <Panel onClosed={focusMascot} />}
    </aside>
  );
}
