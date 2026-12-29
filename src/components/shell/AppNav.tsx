"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { BookOpen, ChevronDown, ClipboardList, FlaskConical, HeartPulse, Menu, MessageCircleHeart, Pin, PinOff, Rotate3d, ScanFace, X, type LucideIcon } from "lucide-react";
import { NAV_BACK, NAV_LATERAL } from "../../lib/motion";
import { NAV_SECTIONS, locate, type NavSection } from "./navigation";
import "../../app/app-shell.css";

const ICONS: Record<NavSection["id"], LucideIcon> = {
  case: ClipboardList,
  chat: MessageCircleHeart,
  assessment: HeartPulse,
  explorer: Rotate3d,
  pulse: ScanFace,
  knowledge: BookOpen,
  research: FlaskConical,
};

const PIN_KEY = "cv-sidebar-pinned";
const EXPAND_DELAY_MS = 280;
const COLLAPSE_DELAY_MS = 120;

const pinListeners = new Set<() => void>();
function subscribePinned(listener: () => void) {
  pinListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    pinListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function readPinned() {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}
function writePinned(next: boolean) {
  try {
    localStorage.setItem(PIN_KEY, next ? "1" : "0");
  } catch {}
  pinListeners.forEach((listener) => listener());
}

interface Tip {
  text: string;
  top: number;
  left: number;
}

function SidebarSection({
  section,
  active,
  activeHref,
  open,
  onToggle,
  onNavigate,
  onTip,
}: {
  section: NavSection;
  active: boolean;
  activeHref?: string;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  onTip: (text?: string, anchor?: HTMLElement) => void;
}) {
  const panelId = `cv-nav-${section.id}`;
  const Icon = ICONS[section.id];
  const [first, ...others] = section.items;
  const several = others.length > 0;
  return (
    <li className={active ? "cv-nav-section is-active" : "cv-nav-section"}>
      <div className="cv-nav-row">
        <Link
          href={first.href}
          transitionTypes={[NAV_LATERAL]}
          className="cv-nav-main"
          aria-current={!several && first.href === activeHref ? "page" : undefined}
          onClick={onNavigate}
          onMouseEnter={(e) => onTip(section.name, e.currentTarget)}
          onMouseLeave={() => onTip()}
        >
          <span className="cv-nav-icon">
            <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="cv-nav-label">{section.name}</span>
        </Link>
        {several && (
          <button type="button" className="cv-nav-more" aria-expanded={open} aria-controls={panelId} aria-label={`More in ${section.name}`} onClick={onToggle}>
            <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
      </div>
      {several && (
        <ul id={panelId} className="cv-nav-sub" hidden={!open}>
          {section.items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                transitionTypes={[NAV_LATERAL]}
                className="cv-nav-link"
                aria-current={item.href === activeHref ? "page" : undefined}
                onClick={onNavigate}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * The application sidebar: seven sections that open with one press. Those with more than one page also list their pages.
 * Wide screens with a mouse: a narrow icon rail that widens on hover (or keyboard focus), pushing the page content aside, or stays
 * expanded while pinned. Narrow or touch screens: a drawer opened from the header menu button.
 */
export function AppSidebar({
  open = false,
  onClose = () => {},
  pinned = false,
  drawer = false,
  onPinnedChange,
}: {
  open?: boolean;
  /** Always a drawer, at every width: full names, no icon rail. */
  drawer?: boolean;
  onClose?: () => void;
  pinned?: boolean;
  onPinnedChange?: (pinned: boolean) => void;
}) {
  const pathname = usePathname() ?? "";
  const { section: activeSection, item: activeItem } = locate(pathname);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const expanded = drawer || pinned || hovered || focused;

  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const schedule = (next: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setHovered(next);
      if (next) setTip(null);
    }, next ? EXPAND_DELAY_MS : COLLAPSE_DELAY_MS);
  };
  const showTip = (text?: string, anchor?: HTMLElement) => {
    if (!text || !anchor) return setTip(null);
    const box = anchor.getBoundingClientRect();
    setTip({ text, top: box.top + box.height / 2, left: box.right + 10 });
  };
  const onFocusCapture = (e: FocusEvent) => {
    if ((e.target as HTMLElement).matches(":focus-visible")) setFocused(true);
  };
  const onBlurCapture = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  };

  return (
    <div
      className="cv-rail"
      data-expanded={expanded}
      data-pinned={pinned}
      onMouseEnter={() => schedule(true)}
      onMouseLeave={() => {
        schedule(false);
        setTip(null);
      }}
      onFocusCapture={onFocusCapture}
      onBlurCapture={onBlurCapture}
    >
      <aside ref={panelRef} tabIndex={-1} id="cv-sidebar" className={open ? "cv-sidebar is-open" : "cv-sidebar"} aria-label="Sidebar">
        <div className="cv-sidebar-head">
          <Link
            href="/"
            transitionTypes={[NAV_BACK]}
            className="cv-sidebar-logo-link"
            title="CardioVanta Home"
            aria-label="CardioVanta, Intelligent Cardiovascular Insight. Home"
            onClick={onClose}
          >
            <Image
              src="/brand/cardiovanta-icon-transparent.webp"
              loading="eager"
              width={192}
              height={205}
              decoding="async"
              alt=""
              className="cv-sidebar-mark"
            />
            <Image
              src="/brand/cardiovanta-horizontal-transparent.webp"
              loading="eager"
              width={640}
              height={192}
              decoding="async"
              alt=""
              className="cv-sidebar-logo"
            />
          </Link>
          {onPinnedChange && (
            <button
              type="button"
              className="cv-pin"
              aria-pressed={pinned}
              aria-label={pinned ? "Unpin sidebar" : "Pin sidebar open"}
              onClick={() => onPinnedChange(!pinned)}
            >
              {pinned ? <PinOff size={16} strokeWidth={1.75} aria-hidden="true" /> : <Pin size={16} strokeWidth={1.75} aria-hidden="true" />}
            </button>
          )}
          <button type="button" className="cv-sidebar-close" aria-label="Close navigation" onClick={onClose}>
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <nav className="cv-nav" aria-label="Main Navigation">
          <ul className="cv-nav-list">
            {NAV_SECTIONS.map((section) => {
              const active = section.id === activeSection?.id;
              const isOpen = toggled[section.id] ?? active;
              return (
                <SidebarSection
                  key={section.id}
                  section={section}
                  active={active}
                  activeHref={active ? activeItem?.href : undefined}
                  open={isOpen}
                  onToggle={() => setToggled((t) => ({ ...t, [section.id]: !isOpen }))}
                  onNavigate={onClose}
                  onTip={showTip}
                />
              );
            })}
          </ul>
        </nav>
      </aside>
      {tip && !expanded && (
        <div className="cv-tip" aria-hidden="true" style={{ top: tip.top, left: tip.left }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** Shared frame for every application page: sidebar, header with breadcrumb, and an actions slot. */
/**
 * `brand` replaces the section / page line in the header (the Heart Explorer names itself there, not on the page).
 * `drawer` keeps the navigation behind the menu button on wide screens too, for a page that fills the window.
 */
export function AppShell({ children, actions, brand, drawer = false }: { children: ReactNode; actions?: ReactNode; brand?: ReactNode; drawer?: boolean }) {
  const pathname = usePathname() ?? "";
  const { section, item } = locate(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const pinned = useSyncExternalStore(subscribePinned, readPinned, () => false);
  const menuRef = useRef<HTMLButtonElement>(null);

  const closeMenu = () => {
    if (!menuOpen) return;
    setMenuOpen(false);
    menuRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") closeMenu();
  };

  return (
    <div className="cv-app" data-pinned={pinned && !drawer} data-nav={drawer ? "drawer" : undefined} onKeyDown={onKeyDown}>
      <AppSidebar open={menuOpen} onClose={closeMenu} pinned={pinned && !drawer} drawer={drawer} onPinnedChange={drawer ? undefined : writePinned} />
      <div className={menuOpen ? "cv-scrim is-open" : "cv-scrim"} aria-hidden="true" onClick={closeMenu} />
      <div className="cv-app-main">
        <header className="cv-header">
          <button
            ref={menuRef}
            type="button"
            className="cv-menu-btn"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            aria-controls="cv-sidebar"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {brand ?? (
            <p className="cv-crumbs">
              <span className="cv-crumb-section">{section?.label ?? "CardioVanta"}</span>
              {item && (
                <>
                  <span className="cv-crumb-sep" aria-hidden="true">/</span>
                  <span className="cv-crumb-page">{item.label}</span>
                </>
              )}
            </p>
          )}
          {actions && <div className="cv-header-actions">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
