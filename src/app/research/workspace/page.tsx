import Link from "next/link";
import { notFound } from "next/navigation";
import { DocShell } from "../../../components/shell/DocShell";
import { Workspace } from "../../../components/research/Workspace";
import "../../workspace.css";

// Decided per request: the same build runs with and without the research platform.
export const dynamic = "force-dynamic";

export const metadata = { title: "Research Workspace | CardioVanta" };

export default function ResearchWorkspace() {
  // The research platform is finished coursework: kept, but its pages exist only where it is configured (Docker Compose).
  if (!process.env.RESEARCH_API_ORIGIN?.trim()) notFound();
  return <DocShell><div className="workspace-page">
    <Link href="/research" className="workspace-link">Back to research</Link>
    <h1>Research workspace</h1>
    <p className="workspace-intro">Manage evaluation metadata and review anonymous explanation feedback. Heart Analysis remains open to everyone.</p>
    <Workspace />
  </div></DocShell>;
}
