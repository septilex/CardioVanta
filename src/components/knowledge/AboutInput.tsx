"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** "About this input": an Assessment input without its own topic. Opens by itself when linked to (#input-ca). */
export function AboutInput({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openIfLinked = () => {
      if (window.location.hash !== `#${id}` || !ref.current) return;
      ref.current.open = true;
      ref.current.scrollIntoView({ block: "center" });
    };
    openIfLinked();
    window.addEventListener("hashchange", openIfLinked);
    return () => window.removeEventListener("hashchange", openIfLinked);
  }, [id]);
  return (
    <details ref={ref} id={id} className="kc-about-input">
      <summary><span>{label}</span></summary>
      <div>{children}</div>
    </details>
  );
}
