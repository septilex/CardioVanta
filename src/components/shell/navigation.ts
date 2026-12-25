import { BookHeart, ClipboardPlus, FlaskConical, HeartPulse, MessageCircleHeart, Rotate3d, type LucideIcon } from "lucide-react";

/** A sub-navigation entry. Only pages that exist are listed. */
export interface NavLink {
  label: string;
  href: string;
  /** Routes below href that also belong to this entry. */
  nested?: boolean;
}

export interface NavSection {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavLink[];
  /** Extra routes that belong to the section without their own sidebar entry. */
  alsoMatches?: string[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "case",
    label: "Case Studio",
    icon: ClipboardPlus,
    items: [{ label: "Teaching Cases", href: "/case" }],
  },
  {
    id: "chat",
    label: "Heart Assistant",
    icon: MessageCircleHeart,
    items: [{ label: "Ask a Question", href: "/chat" }],
  },
  {
    id: "assessment",
    label: "Cardiovascular Assessment",
    icon: HeartPulse,
    items: [
      { label: "Assessment Studio", href: "/assessment" },
      { label: "How the Estimate Works", href: "/about" },
    ],
  },
  {
    id: "explorer",
    label: "3D Heart Explorer",
    icon: Rotate3d,
    items: [{ label: "Heart Explorer", href: "/explorer" }],
  },
  {
    id: "knowledge",
    label: "Heart Health Knowledge Centre",
    icon: BookHeart,
    items: [{ label: "Topics and Inputs", href: "/knowledge", nested: true }],
  },
  {
    id: "research",
    label: "Research Studio",
    icon: FlaskConical,
    items: [
      { label: "Research Overview", href: "/research-studio" },
      { label: "Research & Evidence", href: "/research" },
      { label: "Model Evaluations", href: "/research/evaluations", nested: true },
    ],
    alsoMatches: ["/research/", "/support"],
  },
];

const normalise = (path: string) => path.replace(/\/+$/, "") || "/";

function linkMatches(item: NavLink, path: string) {
  return path === item.href || (item.nested === true && path.startsWith(`${item.href}/`));
}

/** The section and sub-entry the current route belongs to (either may be undefined). */
export function locate(pathname: string): { section?: NavSection; item?: NavLink } {
  const path = normalise(pathname);
  for (const section of NAV_SECTIONS) {
    const item = section.items.find((entry) => linkMatches(entry, path));
    if (item) return { section, item };
  }
  const section = NAV_SECTIONS.find((s) =>
    (s.alsoMatches ?? []).some((prefix) => (prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix))
  );
  return { section };
}
