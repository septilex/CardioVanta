import type { Metadata } from "next";
import { ArrowLink, Container, PageHeader } from "../../../components/ui";
import { Workspace } from "../../../components/research/Workspace";
import "../../../styles/workspace.css";

export const metadata: Metadata = {
  title: "Research workspace",
  description: "Accounts, evaluation-metric imports and anonymous feedback review for CardioVanta researchers, where enabled.",
};

export default function ResearchWorkspace() {
  return (
    <>
      <PageHeader
        eyebrow="Research"
        title="Research workspace"
        lede="Manage evaluation metadata and review anonymous explanation feedback. Accounts are switched on per deployment; the assessment stays open to everyone."
      />
      <div className="workspace-page">
        <Container>
          <Workspace />
          <div className="cv-actions cv-mt">
            <ArrowLink href="/research">Back to research</ArrowLink>
          </div>
        </Container>
      </div>
    </>
  );
}
