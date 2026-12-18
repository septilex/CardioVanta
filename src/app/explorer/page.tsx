import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { UnifiedExplorer } from "./unified/UnifiedExplorer";
import "./unified/unified.css";

export const metadata: Metadata = {
  title: "3D Heart Explorer | CardioVanta",
  description:
    "Explore one 3D teaching model of the adult heart, inside and out: chambers, valves, vessels, interior anatomy, conduction and cross-sections.",
};

/**
 * One canonical heart (anatomy v3) inside the website's own shell. The earlier models (realism v1 and v2, the HRA
 * donor heart) and the first explorer component stay in the repository and in Git history, but are not offered here.
 */
export default function ExplorerPage() {
  return (
    <RouteTransition>
      <AppShell
        brand={
          <p className="ux-brand">
            <Image src="/brand/cardiovanta-icon-transparent.webp" alt="" width={26} height={28} />
            <strong>CardioVanta</strong>
            <span aria-hidden="true">/</span>
            <strong>Heart Explorer</strong>
            <small>Explore the human heart in 3D</small>
          </p>
        }
        actions={
          <Link href="/assessment" className="cv-btn cv-btn--primary">
            Start assessment
          </Link>
        }
      >
        <main className="ux-main">
          <UnifiedExplorer />
        </main>
      </AppShell>
    </RouteTransition>
  );
}
