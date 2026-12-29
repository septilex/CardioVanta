"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useSyncExternalStore } from "react";
import { getServerVoice, getVoice, setLoud, subscribeVoice } from "../../lib/voice";
import { forget, getChat, subscribeChat } from "./store";

/** The chat page's header: her voice on or off, and a new conversation. Nothing of the old one is kept anywhere. */
export function ChatActions() {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const { loud } = useSyncExternalStore(subscribeVoice, getVoice, getServerVoice);
  const Icon = loud ? Volume2 : VolumeX;
  return (
    <>
      <button type="button" className="cv-btn cv-btn--secondary" aria-label={loud ? "Turn the voice off" : "Turn the voice on"} onClick={() => setLoud(!loud)}>
        <Icon aria-hidden="true" size={18} />
        <span className="hcp-wide">{loud ? "Voice on" : "Voice off"}</span>
      </button>
      <button type="button" className="cv-btn cv-btn--secondary" onClick={forget} disabled={busy || !messages.length}>
        New chat
      </button>
    </>
  );
}
