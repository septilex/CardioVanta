"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const HeartAssistant = dynamic(() => import("./HeartAssistant"), { ssr: false });

/** Mounts the assistant once the browser has nothing better to do, so no page waits for it. */
export function HeartAssistantLoader() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Safari has no requestIdleCallback.
    if (!window.requestIdleCallback) {
      const timer = window.setTimeout(() => setReady(true), 1200);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(() => setReady(true), { timeout: 4000 });
    return () => window.cancelIdleCallback(idle);
  }, []);
  return ready ? <HeartAssistant /> : null;
}
