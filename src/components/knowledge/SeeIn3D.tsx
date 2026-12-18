import Link from "next/link";
import { NAV_LATERAL } from "../../lib/motion";

/** A link card to the 3D Heart Explorer, opened on the first structure given. */
export function SeeIn3D({ heading, structures }: { heading: string; structures: readonly string[] }) {
  const href = structures[0] ? `/explorer?s=${structures[0]}` : "/explorer";
  return (
    <Link href={href} transitionTypes={[NAV_LATERAL]} className="kc-3d">
      <span className="kc-kicker">See it in 3D</span>
      <strong>{heading}</strong>
      <span className="kc-3d-action">Open in the Explorer</span>
    </Link>
  );
}
