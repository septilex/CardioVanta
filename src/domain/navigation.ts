/** Site navigation, in one place: the header, the mobile menu and the footer all read these lists. */
export interface NavItem {
  href: string;
  label: string;
  description: string;
}

/** Primary sections, in header order. The home page is reached from the brand mark. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/assessment", label: "Assessment", description: "Estimate CAD probability from 13 inputs" },
  { href: "/model", label: "Model", description: "What is served, and how it works" },
  { href: "/research", label: "Research", description: "Studies, evaluation and sources" },
  { href: "/learn", label: "Learn", description: "Heart and CAD basics" },
  { href: "/about", label: "About", description: "Purpose, principles and roadmap" },
];

export interface FooterGroup {
  title: string;
  links: { href: string; label: string; external?: boolean }[];
}

export const FOOTER_GROUPS: FooterGroup[] = [
  {
    title: "Platform",
    links: [
      { href: "/assessment", label: "Assessment" },
      { href: "/model", label: "Model" },
      { href: "/learn", label: "Learn" },
      { href: "/platform-status", label: "Platform status" },
    ],
  },
  {
    title: "Research",
    links: [
      { href: "/research", label: "Research and evidence" },
      { href: "/research/evaluations", label: "Recorded evaluations" },
      { href: "/research/workspace", label: "Researcher workspace" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: "/about", label: "About" },
      { href: "/privacy", label: "Privacy" },
      { href: "/support", label: "Support" },
      { href: "https://github.com/septilex/CardioVanta", label: "Source code", external: true },
    ],
  },
];

/** The section that owns a path, so nested pages (e.g. /research/evaluations) mark their parent as current. */
export function activeSection(pathname: string): string | null {
  const match = NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return match ? match.href : null;
}
