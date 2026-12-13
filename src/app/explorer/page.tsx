import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "../../components/shell/AppNav";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { NAV_LATERAL } from "../../lib/motion";
import { HeartExplorer } from "./HeartExplorer";
import "./explorer.css";

export const metadata: Metadata = {
  title: "3D Heart Explorer | CardioVanta",
  description:
    "Explore a 3D reference model of an adult heart from the Human Reference Atlas and identify its chambers, great vessels, coronary arteries and cardiac veins.",
};

export default function ExplorerPage() {
  return (
    <RouteTransition>
      <AppShell
        actions={
          <Link href="/assessment" transitionTypes={[NAV_LATERAL]} className="cv-btn cv-btn--primary">
            Start Assessment <span aria-hidden="true">→</span>
          </Link>
        }
      >
        <main className="hx-main">
          <HeartExplorer modelSwitch />
        </main>
      </AppShell>
    </RouteTransition>
  );
}
