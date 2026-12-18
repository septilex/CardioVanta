import { BookHeart, FlaskConical, Globe, HeartPulse, MessageSquareHeart, Rotate3d, type LucideIcon } from "lucide-react";

/** A sub-navigation entry. Entries without an href are planned modules and render as "Coming Soon". */
export interface NavLink {
  label: string;
  href?: string;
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
  { id: "assistant", label: "AI Heart Assistant", icon: MessageSquareHeart, items: [] },
  { id: "global", label: "Global Cardiovascular Intelligence", icon: Globe, items: [] },
  {
    id: "research",
    label: "Research Studio",
    icon: FlaskConical,
    items: [
      { label: "Research Overview", href: "/research-studio" },
      { label: "Research & Evidence", href: "/research" },
      { label: "Dataset Explorer" },
      { label: "Model Laboratory" },
      { label: "Model Evaluations", href: "/research/evaluations", nested: true },
      { label: "Research Projects" },
      { label: "Literature Library" },
      { label: "Publications" },
    ],
    alsoMatches: ["/research/", "/support"],
  },
];

export const isAvailable = (section: NavSection) => section.items.some((item) => item.href);

const normalise = (path: string) => path.replace(/\/+$/, "") || "/";

function linkMatches(item: NavLink, path: string) {
  if (!item.href) return false;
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
