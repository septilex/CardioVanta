import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { hubInputs } from "../../content/knowledge/hub";
import { assistant, type FieldId, type PageKind } from "./bus";
import { dispatch, getSnapshot } from "./store";

const TICK_MS = 1000;
const PING_MS = 1000;
const FAR = 0.7;
const TOPIC = /^\/knowledge\/([^/]+)$/;

/** The result appears inside /assessment, so the only thing looked at is whether its section exists. */
function pageKind(path: string): PageKind {
  if (path === "/") return "home";
  if (path === "/assessment") return document.getElementById("result-section") ? "results" : "assessment";
  if (path === "/explorer") return "explorer";
  if (path === "/case") return "case";
  if (path === "/chat") return "chat";
  if (path === "/knowledge") return "knowledge-hub";
  return TOPIC.test(path) ? "knowledge-topic" : "other";
}

const normalise = (path: string) => path.replace(/\/+$/, "") || "/";
const isField = (id: string | null | undefined): id is FieldId => !!id && Object.hasOwn(hubInputs, id);

const isFormField = (target: EventTarget | null): target is Element => target instanceof Element && target.matches("input, select, textarea");

/** Which Assessment input an element belongs to, from its name only. */
function fieldOf(target: EventTarget | null): FieldId | null {
  const name = isFormField(target) ? target.getAttribute("name") : null;
  return isField(name) ? name : null;
}

/**
 * The assistant's only view of the page: the address, and document-level passive listeners that say that something
 * happened. Field values, keys and page text are never read. `onTick` runs once a second while the page can be seen.
 */
export function useAssistantContext(onTick: () => void) {
  const path = normalise(usePathname());

  useEffect(() => assistant.subscribe(dispatch), []);

  useEffect(() => {
    assistant.emit({ type: "route", path, page: pageKind(path) });
    const slug = TOPIC.exec(path)?.[1];
    if (slug) assistant.emit({ type: "knowledge-topic-view", slug });
    // A link such as /explorer?s=left-ventricle selects its structure before the assistant has loaded.
    const linked = path === "/explorer" ? new URLSearchParams(window.location.search).get("s") : null;
    if (linked) assistant.emit({ type: "explorer-select", structureId: linked });
  }, [path]);

  useEffect(() => {
    const last = { any: 0, typing: 0 };
    const ping = (event: Event) => {
      const typing = (event.type === "keydown" || event.type === "input") && isFormField(event.target);
      const now = Date.now();
      if (now - last[typing ? "typing" : "any"] < PING_MS) return;
      last.any = now;
      if (typing) last.typing = now;
      assistant.emit({ type: "interaction", typing });
    };
    const onFocus = (event: FocusEvent) => {
      const fieldId = window.location.pathname.startsWith("/assessment") ? fieldOf(event.target) : null;
      if (fieldId) assistant.emit({ type: "assessment-field-focus", fieldId });
    };
    const onBlur = (event: FocusEvent) => {
      const fieldId = fieldOf(event.target);
      if (fieldId && fieldOf(event.relatedTarget) !== fieldId) assistant.emit({ type: "assessment-field-focus", fieldId: null });
    };
    const onVisibility = () => dispatch({ type: "tab", visible: !document.hidden });

    const tick = () => {
      if (document.hidden || document.fullscreenElement) return;
      const { visit } = getSnapshot();
      const page = pageKind(visit.path);
      if (page !== visit.page) assistant.emit({ type: "route", path: visit.path, page });
      if (page === "knowledge-topic" && !visit.scrolledFar) {
        const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
        if (scrollTop >= FAR * (scrollHeight - clientHeight)) dispatch({ type: "scrolled-far" });
      }
      onTick();
    };

    // Capture, because scrolling inside a panel does not bubble.
    const options = { passive: true, capture: true } as const;
    const pings = ["pointerdown", "keydown", "wheel", "touchstart", "scroll", "input"] as const;
    for (const type of pings) document.addEventListener(type, ping, options);
    document.addEventListener("focusin", onFocus, options);
    document.addEventListener("focusout", onBlur, options);
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    const timer = window.setInterval(tick, TICK_MS);
    return () => {
      for (const type of pings) document.removeEventListener(type, ping, options);
      document.removeEventListener("focusin", onFocus, options);
      document.removeEventListener("focusout", onBlur, options);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [onTick]);
}
