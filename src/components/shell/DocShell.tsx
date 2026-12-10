import Link from "next/link";
import type { ReactNode } from "react";
import { AppShell } from "./AppNav";
import { RouteTransition } from "../motion/RouteTransition";
import { NAV_LATERAL } from "../../lib/motion";
import "../../app/doc-page.css";

/** Frame for the reading pages (Research, About and their sub-pages): the shared app shell and a page transition. */
export function DocShell({ children }: { children: ReactNode }) {
  return (
    <RouteTransition>
      <AppShell
        actions={
          <Link href="/assessment" transitionTypes={[NAV_LATERAL]} className="cv-btn cv-btn--primary">
            Start Assessment <span aria-hidden="true">→</span>
          </Link>
        }
      >
        <div className="doc-progress" aria-hidden="true" />
        <main className="cv-doc-main">{children}</main>
      </AppShell>
    </RouteTransition>
  );
}
