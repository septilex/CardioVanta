import type { Metadata } from "next";
import { ArrowLink, Container, PageHeader } from "../../components/ui";
import { Support } from "../../components/research/Support";
import "../../styles/workspace.css";

export const metadata: Metadata = { title: "Support the project" };

export default function SupportPage() {
  return (
    <>
      <PageHeader
        eyebrow="Project support"
        title="Support the learning behind CardioVanta"
        lede="A test checkout for voluntary project support. The assessment is free, and support is never connected to an assessment or a medical service."
      />
      <div className="workspace-page">
        <Container>
          <Support />
          <div className="cv-actions cv-mt">
            <ArrowLink href="/about">About CardioVanta</ArrowLink>
          </div>
        </Container>
      </div>
    </>
  );
}
