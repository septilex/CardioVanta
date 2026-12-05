import Image from "next/image";
import Link from "next/link";

/**
 * The brand mark: the heart icon plus a live-text wordmark. Live text stays sharp at every size, reads on light and
 * dark surfaces, and is announced once ("CardioVanta home").
 */
export function Brand({ inverse = false, asLink = true }: { inverse?: boolean; asLink?: boolean }) {
  const mark = (
    <>
      <Image src="/brand/cardiovanta-icon-transparent.webp" alt="" width={287} height={306} className="cv-brand-icon" priority={false} />
      <span className={inverse ? "cv-wordmark cv-wordmark--inverse" : "cv-wordmark"} aria-hidden="true">
        Cardio<span>Vanta</span>
      </span>
    </>
  );
  if (!asLink) return <span className="cv-brand">{mark}<span className="sr-only">CardioVanta</span></span>;
  return (
    <Link href="/" className="cv-brand" aria-label="CardioVanta home">
      {mark}
    </Link>
  );
}
