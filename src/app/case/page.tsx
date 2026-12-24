import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import ECG_TEST from "../../../experiments/results/ecg_infarct_test.json";
import MODEL from "../../../artifacts/before-scans/1.0.0/metadata.json";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { CaseStudio } from "./CaseStudio";
import "../explorer/unified/unified.css";
import "./case.css";

export const metadata: Metadata = {
  title: "Case Studio | CardioVanta",
  description: "Open a heart case, estimate coronary artery disease before and after scans, read an ECG, and see each measurement on a 3D heart.",
};

export default function CasePage() {
  const { hungary, long_beach } = MODEL.leave_one_hospital_out;
  return (
    <RouteTransition>
      <AppShell
        brand={
          <p className="ux-brand">
            <Image src="/brand/cardiovanta-icon-transparent.webp" alt="" width={26} height={28} />
            <strong>CardioVanta</strong>
            <span aria-hidden="true">/</span>
            <strong>Case Studio</strong>
            <small>Estimates, an ECG and one heart</small>
          </p>
        }
        actions={
          <Link href="/explorer" className="cv-btn cv-btn--primary">
            Open Heart Explorer
          </Link>
        }
      >
        <main className="ux-main">
          <CaseStudio auc={{ hungary: hungary.roc_auc, longBeach: long_beach.roc_auc }} ecgTest={ECG_TEST.results} />
        </main>
      </AppShell>
    </RouteTransition>
  );
}
