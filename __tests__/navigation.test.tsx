/**
 * Site navigation: one header and one footer for every route, the active section marked, a disclosure menu on narrow
 * screens, and the Research and About pages rendering their content.
 */
import React, { StrictMode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { SiteHeader, NAV_ITEMS } from "../src/components/shell/SiteHeader";
import { SiteFooter } from "../src/components/shell/SiteFooter";
import ResearchPage from "../src/app/research/page";
import AboutPage from "../src/app/about/page";

let mockPath = "/";
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  usePathname: () => mockPath,
}));
jest.mock("../src/lib/api", () => ({
  ...jest.requireActual("../src/lib/api"),
  fetchResearchEvaluations: jest.fn(() => new Promise(() => {})),
}));

const EXPECTED = [
  ["Assessment", "/assessment"],
  ["Model", "/model"],
  ["Research", "/research"],
  ["Learn", "/learn"],
  ["About", "/about"],
] as const;

beforeEach(() => {
  mockPath = "/";
});

describe("Header navigation", () => {
  it("links every section to its route (no inert items)", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual(EXPECTED);
    expect(screen.getByRole("link", { name: "CardioVanta home" })).toHaveAttribute("href", "/");
  });

  it.each([
    ["/assessment", "Assessment"],
    ["/model", "Model"],
    ["/research", "Research"],
    ["/research/evaluations", "Research"],
    ["/learn", "Learn"],
    ["/about", "About"],
  ])("marks %s as part of %s", (path, label) => {
    mockPath = path;
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const current = within(nav).getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual([label]);
  });

  it("does not mark Home as current inside the app", () => {
    mockPath = "/research";
    render(<SiteHeader />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("navigation", { name: "Sections" });
    expect(within(menu).getByRole("link", { name: /^Home/ })).not.toHaveAttribute("aria-current");
    expect(within(menu).getByRole("link", { name: /^Research/ })).toHaveAttribute("aria-current", "page");
  });

  it("offers the same sections on narrow screens, behind a labelled disclosure", () => {
    mockPath = "/about";
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull(); // hidden

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("navigation", { name: "Sections" });
    const links = within(menu).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", ...EXPECTED.map(([, href]) => href)]);
    expect(within(menu).getByRole("link", { name: /^About/ })).toHaveAttribute("aria-current", "page");
  });

  it("closes the menu with Escape and returns focus to the button", () => {
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("navigation", { name: "Sections" }), { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(button);
  });

  it("hides the header call to action on the assessment itself", () => {
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Start assessment" })).toHaveAttribute("href", "/assessment");
    mockPath = "/assessment";
    render(<SiteHeader />);
    expect(screen.getAllByRole("link", { name: "Start assessment" })).toHaveLength(1);
  });

  it("keeps the section list in one place", () => {
    expect(NAV_ITEMS.map((i) => [i.label, i.href])).toEqual(EXPECTED);
  });
});

describe("Header scroll state: one subscription for the lifetime of the header", () => {
  let add: jest.SpyInstance;
  let remove: jest.SpyInstance;
  const scrollCalls = (spy: jest.SpyInstance) => spy.mock.calls.filter(([type]) => type === "scroll");

  beforeEach(() => {
    add = jest.spyOn(window, "addEventListener");
    remove = jest.spyOn(window, "removeEventListener");
  });
  afterEach(() => {
    add.mockRestore();
    remove.mockRestore();
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("separates the header from the page after scrolling", () => {
    const { container } = render(<SiteHeader />);
    const header = container.querySelector("header")!;
    expect(header).not.toHaveClass("is-scrolled");
    Object.defineProperty(window, "scrollY", { configurable: true, value: 200 });
    fireEvent.scroll(window);
    expect(header).toHaveClass("is-scrolled");
  });

  it("removes the same listener it added when the header unmounts", () => {
    const { unmount } = render(<SiteHeader />);
    const [[, listener]] = scrollCalls(add);
    unmount();
    expect(scrollCalls(remove).map(([, l]) => l)).toContain(listener);
  });

  it("keeps no extra scroll listener after Strict Mode re-runs the effect", () => {
    const { unmount } = render(
      <StrictMode>
        <SiteHeader />
      </StrictMode>,
    );
    expect(scrollCalls(add).length - scrollCalls(remove).length).toBe(1);
    unmount();
    expect(scrollCalls(add).length - scrollCalls(remove).length).toBe(0);
  });
});

describe("Footer", () => {
  it("carries the intended-use statement and links to status, privacy and source", () => {
    render(<SiteFooter />);
    expect(screen.getByText(/not clinically validated and must not be used for diagnosis/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Platform status" })).toHaveAttribute("href", "/platform-status");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    const source = screen.getByRole("link", { name: /Source code/ });
    expect(source).toHaveAttribute("target", "_blank");
    expect(source.getAttribute("rel")).toContain("noopener");
  });
});

describe("Research page", () => {
  it("renders the evidence sections", () => {
    render(<ResearchPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Research & Evidence" })).toBeInTheDocument();
    for (const name of [
      "An auditable model, not a black box",
      "How the training recipe performs on its own data",
      "The cohorts behind the research",
      "What has been done, in order",
      "Every recorded evaluation, by model and cohort",
      "Where the evidence stops",
      "Read the sources",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
  });

  it("reports the H2.1 figures exactly as published, framed as development-cohort results", () => {
    render(<ResearchPage />);
    const table = screen.getAllByRole("table")[0];
    const row = (name: string) => within(table).getByRole("row", { name: new RegExp(`^${name}`) });
    expect(row("ROC-AUC")).toHaveTextContent("0.911");
    expect(row("Calibration slope")).toHaveTextContent("1.267");
    expect(row("Calibration slope")).toHaveTextContent("1.003");
    expect(row("Brier score")).toHaveTextContent("0.117");
    expect(row("Log loss")).toHaveTextContent("0.380");
    expect(screen.getByText(/These are development-cohort results, not external validation/)).toBeInTheDocument();
  });

  it("describes the served model, not a retired one or a paused service", () => {
    render(<ResearchPage />);
    expect(screen.getByText(/Research · cardiovanta-lr13 1\.1\.1/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/currently paused|not yet in a released model/i);
  });

  it("links every source to a file on the repository's main branch, opening in a new tab", () => {
    render(<ResearchPage />);
    const docs = screen.getByRole("heading", { level: 2, name: "Read the sources" }).closest("section")!;
    const links = within(docs).getAllByRole("link");
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const link of links) {
      expect(link.getAttribute("href")).toMatch(/^https:\/\/github\.com\/septilex\/CardioVanta\/blob\/main\//);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
    }
  });
});

describe("About page", () => {
  it("renders identity, principles, roadmap and the intended-use statement", () => {
    render(<AboutPage />);
    expect(screen.getByRole("heading", { level: 1, name: "About CardioVanta" })).toBeInTheDocument();
    expect(screen.getByText(/Understand the CAD estimate, its explanation and its limits/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Built to be checked, not just believed" })).toBeInTheDocument();
    const roadmap = screen.getByRole("heading", { level: 2, name: "Planned, and not built yet" }).closest("section")!;
    expect(within(roadmap).getAllByText("Planned · not built")).toHaveLength(3);
    expect(
      screen.getByText(/not clinically validated and must not be used for diagnosis, treatment decisions or emergency medical decisions/),
    ).toBeInTheDocument();
  });

  it("links on to Research, the assessment and Privacy", () => {
    render(<AboutPage />);
    const next = screen.getByRole("navigation", { name: "Continue" });
    expect(within(next).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/research", "/assessment", "/privacy"]);
  });
});
