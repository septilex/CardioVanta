"use client";

/**
 * Global header: brand, primary sections, assessment call to action, and a disclosure menu on narrow screens.
 *
 * State ownership:
 * - the open menu is remembered as the path it was opened on, so navigating anywhere closes it without an effect;
 * - "scrolled" comes from one passive scroll subscription for the lifetime of the header, removed on unmount.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { NAV_ITEMS, activeSection } from "../../domain/navigation";
import { Icon } from "../ui/Icon";
import { Brand } from "./Brand";

export { NAV_ITEMS };

/** The page has scrolled far enough for the header to separate itself from the content. */
export const SCROLL_THRESHOLD = 12;

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const current = activeSection(pathname);
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const [scrolled, setScrolled] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > SCROLL_THRESHOLD);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const close = () => {
    setOpenOn(null);
    buttonRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      close();
    }
  };

  return (
    <header className={scrolled ? "cv-header is-scrolled" : "cv-header"} onKeyDown={onKeyDown}>
      <div className="cv-container cv-header-inner">
        <Brand />
        <nav className="cv-nav" aria-label="Primary">
          <ul>
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} aria-current={current === item.href ? "page" : undefined}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {current !== "/assessment" && (
          <Link href="/assessment" className="cv-btn cv-btn--primary cv-btn--sm cv-header-cta">
            Start assessment
          </Link>
        )}
        <button
          ref={buttonRef}
          type="button"
          className="cv-menu-button"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpenOn(open ? null : pathname)}
        >
          <Icon name={open ? "close" : "menu"} />
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <nav id={menuId} className="cv-mobile-nav" aria-label="Sections" hidden={!open}>
        <div className="cv-container">
          <ul>
            <li>
              <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
                Home<span>What CardioVanta is</span>
              </Link>
            </li>
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} aria-current={current === item.href ? "page" : undefined}>
                  {item.label}
                  <span>{item.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </header>
  );
}
