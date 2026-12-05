/**
 * Design-system primitives. All are server-safe (no hooks, no "use client"), so pages stay server-rendered and only
 * interactive features ship JavaScript. Styles: src/styles/components.css.
 */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { STATUS_LABEL, type CapabilityStatus } from "../../domain/platform";

export { Icon, type IconName };

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
export { cx };

/* ─── Layout ───────────────────────────────────────────────────────────────────────── */

export function Container({ narrow, className, children }: { narrow?: boolean; className?: string; children: ReactNode }) {
  return <div className={cx("cv-container", narrow && "cv-container--narrow", className)}>{children}</div>;
}

type Tone = "plain" | "tint" | "surface" | "night";

export function Section({
  id,
  tone = "plain",
  labelledBy,
  className,
  children,
}: {
  id?: string;
  tone?: Tone;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const toneClass = tone === "plain" ? null : tone === "night" ? "cv-night" : `cv-section--${tone}`;
  return (
    <section id={id} aria-labelledby={labelledBy} className={cx("cv-section", toneClass, className)}>
      <Container>{children}</Container>
    </section>
  );
}

export function SectionHead({
  id,
  eyebrow,
  title,
  children,
  level = 2,
}: {
  id: string;
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="cv-section-head">
      {eyebrow && <p className="cv-eyebrow">{eyebrow}</p>}
      <Heading id={id}>{title}</Heading>
      {children && <div className="cv-lede">{children}</div>}
    </div>
  );
}

/** Header band for every page except home: eyebrow, h1, lede and optional facts. */
export function PageHeader({
  eyebrow,
  title,
  lede,
  meta,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
  meta?: ReactNode[];
  children?: ReactNode;
}) {
  return (
    <header className="cv-page-head">
      <Container>
        <p className="cv-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {lede && <p className="cv-lede">{lede}</p>}
        {meta && meta.length > 0 && (
          <ul className="cv-page-head-meta" aria-label="Key facts">
            {meta.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        )}
        {children}
      </Container>
    </header>
  );
}

/* ─── Actions ──────────────────────────────────────────────────────────────────────── */

type Variant = "primary" | "secondary" | "ghost" | "inverse" | "outline-inverse";

export function ButtonLink({
  href,
  variant = "primary",
  size,
  icon,
  children,
  ...rest
}: { href: string; variant?: Variant; size?: "sm"; icon?: IconName; children: ReactNode } & Omit<
  ComponentProps<typeof Link>,
  "href" | "className"
>) {
  return (
    <Link href={href} className={cx("cv-btn", `cv-btn--${variant}`, size && `cv-btn--${size}`)} {...rest}>
      {children}
      {icon && <Icon name={icon} width={18} height={18} />}
    </Link>
  );
}

export function ArrowLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  if (external) {
    return (
      <a className="cv-link-arrow" href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <Icon name="external" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link className="cv-link-arrow" href={href}>
      {children}
      <Icon name="arrowRight" />
    </Link>
  );
}

/* ─── Status and messaging ─────────────────────────────────────────────────────────── */

export function StatusTag({ status }: { status: CapabilityStatus }) {
  return <span className={`cv-tag cv-tag--${status}`}>{STATUS_LABEL[status]}</span>;
}

export function Tag({ tone, children, plain }: { tone?: string; children: ReactNode; plain?: boolean }) {
  return <span className={cx("cv-tag", tone && `cv-tag--${tone}`, plain && "cv-tag--plain")}>{children}</span>;
}

type CalloutTone = "info" | "caution" | "critical" | "neutral";
const CALLOUT_ICON: Record<CalloutTone, IconName> = { info: "info", caution: "alert", critical: "alert", neutral: "shield" };

export function Callout({
  tone = "info",
  role,
  children,
  className,
}: {
  tone?: CalloutTone;
  role?: "note" | "status" | "alert";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("cv-callout", tone !== "info" && `cv-callout--${tone}`, className)} role={role}>
      <Icon name={CALLOUT_ICON[tone]} />
      <div>{children}</div>
    </div>
  );
}

/* ─── Content ─────────────────────────────────────────────────────────────────────── */

export function Figure({ plate, caption, children }: { plate: string; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="cv-figure">
      {children}
      <figcaption>
        <span className="cv-plate">{plate}</span>
        <span>{caption}</span>
      </figcaption>
    </figure>
  );
}

export function SourceList({ items }: { items: { href: string; title: string; note: string }[] }) {
  return (
    <ul className="cv-link-list">
      {items.map((item) => (
        <li key={item.href}>
          <a href={item.href} target="_blank" rel="noopener noreferrer">
            <strong>{item.title}</strong>
            <span>{item.note}</span>
            <Icon name="external" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** In-page section links (sticky under the header). */
export function PageToc({ label, items }: { label: string; items: { id: string; label: string }[] }) {
  return (
    <nav className="cv-toc" aria-label={label}>
      <Container>
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`}>{item.label}</a>
            </li>
          ))}
        </ul>
      </Container>
    </nav>
  );
}

/** ECG trace used as a decorative rule. */
export function EcgRule({ className }: { className?: string }) {
  return (
    <svg className={cx("cv-ecg", className)} viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path
        d="M0 24h170l8-6 7 6h20l6 4 8-26 9 34 7-12h22l10-8 12 8h321"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
