import type { Metadata } from "next";
import Image from "next/image";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { PulseReader } from "./PulseReader";
import "../explorer/unified/unified.css";
import "./pulse.css";

export const metadata: Metadata = {
  title: "Your Pulse | CardioVanta",
  description: "An experiment: read your pulse with the camera. The video stays in your browser.",
};

export default function PulsePage() {
  return (
    <RouteTransition>
      <AppShell
        brand={
          <p className="ux-brand">
            <Image src="/brand/cardiovanta-icon-transparent.webp" alt="" width={26} height={28} />
            <strong>CardioVanta</strong>
            <span aria-hidden="true">/</span>
            <strong>Your Pulse</strong>
          </p>
        }
      >
        <main className="ux-main">
          <PulseReader />
        </main>
      </AppShell>
    </RouteTransition>
  );
}
