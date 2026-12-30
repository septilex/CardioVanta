import type { Metadata } from "next";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { UnifiedExplorer } from "./unified/UnifiedExplorer";
import "./unified/unified.css";
import "./unified/five-buttons.css";

export const metadata: Metadata = {
  title: "3D Heart Explorer | CardioVanta",
  description:
    "Explore one 3D teaching model of the adult heart: watch it beat, follow the blood, take off its layers, open it and find any part.",
};

/**
 * One canonical heart (anatomy v3), filling the page behind the site's menu button. The earlier models (realism v1 and
 * v2, the HRA donor heart) and the first explorer component stay in the repository and in Git history, but are not
 * offered here.
 */
export default function ExplorerPage() {
  return (
    <RouteTransition>
      <AppShell drawer brand={<span className="sr-only">Heart Explorer</span>}>
        <main className="fx-main">
          <UnifiedExplorer />
        </main>
      </AppShell>
    </RouteTransition>
  );
}
