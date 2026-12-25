"use client";

import { useSyncExternalStore } from "react";
import { forget, getChat, subscribeChat } from "./store";

/** Clears the conversation. Nothing of it is kept anywhere. */
export function NewChat() {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  return (
    <button type="button" className="cv-btn cv-btn--secondary" onClick={forget} disabled={busy || !messages.length}>
      New chat
    </button>
  );
}
