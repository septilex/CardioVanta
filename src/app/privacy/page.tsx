import type { Metadata } from "next";
import { ArrowLink, Callout, PageHeader, Section, SectionHead, Tag } from "../../components/ui";
import { sourceUrl } from "../../domain/model";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "What CardioVanta processes and stores, where, and for how long. Assessment inputs and results are not stored.",
};

/** Summarises docs/privacy.md (the authoritative, reviewed description). Keep the two in step. */
const FLOWS = [
  {
    flow: "Assessment",
    active: "Live",
    processed: "The 13 measurements you enter; the probability, outcome and explanations returned.",
    stored: "Nothing. The result goes back to your browser only and is gone when you leave the page.",
    retention: "Not stored",
  },
  {
    flow: "Operational logs",
    active: "Live",
    processed: "Request ID, endpoint, status, timing, model version and error type.",
    stored: "Hosting-platform logs. No health values, results or field names.",
    retention: "The hosting plan's log retention",
  },
  {
    flow: "Drift telemetry",
    active: "Off",
    processed: "A rounded probability and whether any input was outside the development range.",
    stored: "A separate log record with no request ID, so it cannot be joined to a request.",
    retention: "As operational logs",
  },
  {
    flow: "Explanation feedback",
    active: "Off",
    processed: "A yes or no vote, the result tab and the model version.",
    stored: "The vote and its times, a hash of the one-time edit key. No address, no free text, no health data.",
    retention: "180 days, then deleted automatically",
  },
  {
    flow: "Research accounts",
    active: "Off",
    processed: "Email and password.",
    stored: "Email, an Argon2id password hash, roles and refresh-session hashes.",
    retention: "Until an administrator deletes the account",
  },
  {
    flow: "AI explanation",
    active: "Off",
    processed: "The probability, outcome and direction of each contribution would be sent to OpenAI; no raw measurements.",
    stored: "A hash of the signed request token and usage counters.",
    retention: "10 minutes (token), 1 minute and 1 day (counters)",
  },
  {
    flow: "Test support payments",
    active: "Off",
    processed: "Amount and checkout ID. Card details stay with Stripe.",
    stored: "A payment record, not linked to any account or assessment.",
    retention: "Kept as a financial record",
  },
];

export default function PrivacyPage() {
  return (
    <>
      <PageHeader
        eyebrow="Privacy"
        title="What CardioVanta stores, and what it does not"
        lede="The measurements you enter are sensitive health information. This page lists every flow of data, what is kept and for how long. “Off” means switched off on the public deployment."
      />
      <Section labelledBy="flows-title">
        <SectionHead id="flows-title" eyebrow="Data flows" title="Every flow, in one table" />
        <div className="cv-table-wrap">
          <table className="cv-table cv-flow-table">
            <caption>Summary of the project&apos;s privacy documentation, which has the technical detail.</caption>
            <thead>
              <tr>
                <th scope="col">Flow</th>
                <th scope="col">On the public site</th>
                <th scope="col">Processed</th>
                <th scope="col">Stored</th>
                <th scope="col">Kept for</th>
              </tr>
            </thead>
            <tbody>
              {FLOWS.map((f) => (
                <tr key={f.flow}>
                  <th scope="row">{f.flow}</th>
                  <td>
                    <Tag tone={f.active === "Live" ? "live" : "planned"}>{f.active}</Tag>
                  </td>
                  <td>{f.processed}</td>
                  <td>{f.stored}</td>
                  <td>{f.retention}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Callout tone="neutral" role="note" className="cv-mt">
          <strong>Limits of this page.</strong> It describes how the software behaves, not legal compliance, and it has not
          been reviewed by a privacy professional. Platform log retention is set by the hosting plan.
        </Callout>
        <div className="cv-actions cv-mt">
          <ArrowLink href={sourceUrl("docs/privacy.md")} external>
            Full privacy and retention documentation
          </ArrowLink>
        </div>
      </Section>
    </>
  );
}
