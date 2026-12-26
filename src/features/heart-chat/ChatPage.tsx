"use client";

import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { libraryStatus, type LibraryStatus } from "../../lib/library";
import { Chat } from "./Chat";
import "./chat.css";

const count = (n: number) => n.toLocaleString("en-GB");

/** The full-page conversation. It is the same one the helper's panel shows. */
export function ChatPage() {
  const [library, setLibrary] = useState<LibraryStatus | null>(null);
  useEffect(() => {
    let here = true;
    void libraryStatus().then((status) => here && setLibrary(status));
    return () => {
      here = false;
    };
  }, []);

  return (
    <main className="hcp hc-scope">
      <Chat
        intro={
          <>
            <Image src="/heart-assistant/hero-320.webp" alt="" width={302} height={320} priority />
            <h1>Ask about the heart</h1>
            <p>
              {library
                ? `I search ${count(library.sources)} sources on this computer, including ${count(library.papers)} research papers, and ${library.writes ? "answer in simple words" : "show you what they say"}.`
                : "I search CardioVanta's own pages and show you what they say, with the sources."}
            </p>
          </>
        }
        link={(href, label) => (
          <Link href={href} className="ha-source">
            {label}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
        )}
      />
      <p className="hcp-note">{library ? "Answers come from the sources shown. An answer written by AI says so." : "Answers are quoted from their sources, not written by an AI."} This is a study guide, not medical advice.</p>
    </main>
  );
}
