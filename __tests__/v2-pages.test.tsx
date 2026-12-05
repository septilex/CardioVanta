/**
 * V2 content routes: model, learn, privacy, platform pages, 404, and the integrity of every internal link.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import ModelPage from "../src/app/model/page";
import LearnPage from "../src/app/learn/page";
import PrivacyPage from "../src/app/privacy/page";
import NotFound from "../src/app/not-found";
import { FOOTER_GROUPS, NAV_ITEMS } from "../src/domain/navigation";
import { CAPABILITIES, ROADMAP } from "../src/domain/platform";
import { SOURCES } from "../src/domain/research";
import { FEATURE_ORDER } from "../src/types/generated-features";
import { CORONARY_LABELS } from "../src/components/anatomy/CoronarySchematic";

const ROOT = path.resolve(__dirname, "..");
const routeExists = (href: string) => {
  const clean = href.split("#")[0].replace(/\/$/, "");
  return fs.existsSync(path.join(ROOT, "src", "app", clean, "page.tsx"));
};

describe("Internal links", () => {
  it("every header, footer and capability link points to a route that exists", () => {
    const hrefs = [
      ...NAV_ITEMS.map((i) => i.href),
      ...FOOTER_GROUPS.flatMap((g) => g.links.filter((l) => !l.external).map((l) => l.href)),
      ...CAPABILITIES.flatMap((c) => (c.href ? [c.href] : [])),
    ];
    expect(hrefs.filter((href) => !routeExists(href))).toEqual([]);
  });

  it("planned capabilities have no route, and every roadmap note exists in the repository", () => {
    expect(CAPABILITIES.filter((c) => c.status === "planned" && c.href)).toEqual([]);
    for (const item of ROADMAP) expect(fs.existsSync(path.join(ROOT, item.doc))).toBe(true);
  });

  it("every cited source document exists in the repository", () => {
    expect(SOURCES.filter((doc) => !fs.existsSync(path.join(ROOT, doc.path))).map((d) => d.path)).toEqual([]);
  });
});

describe("Model page", () => {
  it("lists exactly the 13 contract inputs, with their codes", () => {
    render(<ModelPage />);
    const table = within(screen.getByRole("heading", { level: 2, name: "Thirteen inputs, defined by one contract" }).closest("section")!).getByRole("table");
    const codes = within(table).getAllByRole("row").slice(1).map((row) => row.querySelector("td code")?.textContent);
    expect([...codes].sort()).toEqual([...FEATURE_ORDER].sort());
  });

  it("describes the served model and its limits", () => {
    render(<ModelPage />);
    expect(screen.getAllByText(/cardiovanta-lr13/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.1.1").length).toBeGreaterThan(0);
    expect(screen.getByText(/No validated decision threshold/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No external validation" })).toBeInTheDocument();
    expect(screen.getByText(/Two codes are missing values, not findings/)).toBeInTheDocument();
  });
});

describe("Learn page", () => {
  it("explains every input and labels the anatomy schematic", () => {
    render(<LearnPage />);
    const section = screen.getByRole("heading", { level: 2, name: "What each input records" }).closest("section")!;
    for (const id of FEATURE_ORDER) expect(within(section).getByText(id)).toBeInTheDocument();
    const schematic = screen.getByRole("img", { name: /Schematic of the heart and coronary arteries/ });
    for (const label of CORONARY_LABELS) expect(within(schematic).getByText(label.name)).toBeInTheDocument();
    expect(screen.getByText(/not to scale/)).toBeInTheDocument();
  });

  it("is honest that the model cannot see anyone's anatomy, and gives emergency guidance", () => {
    render(<LearnPage />);
    expect(screen.getByRole("heading", { name: "What a model of 13 numbers cannot see" })).toBeInTheDocument();
    expect(screen.getByText(/Call your local emergency number/)).toBeInTheDocument();
  });
});

describe("Privacy page", () => {
  it("states that assessments are not stored and marks disabled flows as off", () => {
    render(<PrivacyPage />);
    const assessment = screen.getByRole("row", { name: /^Assessment/ });
    expect(assessment).toHaveTextContent("Not stored");
    expect(screen.getByRole("row", { name: /^AI explanation/ })).toHaveTextContent("Off");
  });
});

describe("Not found", () => {
  it("offers a way home", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
  });
});
