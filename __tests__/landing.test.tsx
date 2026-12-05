import React from "react";
import { render, screen, within } from "@testing-library/react";
import HomePage from "../src/app/page";
import { CAPABILITIES } from "../src/domain/platform";

describe("Home page", () => {
  it("says what CardioVanta is and what its estimate concerns", () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: "Cardiovascular intelligence, built to be checked." })).toBeInTheDocument();
    expect(screen.getByText(/Understand a research estimate of existing coronary artery disease/i)).toBeInTheDocument();
    expect(screen.getByText(/Not a diagnosis, not a prediction of future events/)).toBeInTheDocument();
    expect(screen.getByText(/cardiovanta-lr13 1\.1\.1/)).toBeInTheDocument();
  });

  it("links to the assessment", () => {
    render(<HomePage />);
    const links = screen.getAllByRole("link", { name: /Start the assessment/i });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((link) => expect(link).toHaveAttribute("href", "/assessment"));
  });

  it("labels every capability honestly and never links a planned one", () => {
    render(<HomePage />);
    const section = (name: RegExp) => screen.getByRole("heading", { level: 2, name }).closest("section")!;
    const platform = within(section(/One instrument, done properly/).querySelector("ul")!).getAllByRole("listitem");
    const roadmap = within(section(/Where CardioVanta is going/).querySelector("ul")!).getAllByRole("listitem");
    for (const capability of CAPABILITIES) {
      if (capability.status === "planned") {
        const item = roadmap.find((li) => li.textContent?.includes(capability.name))!;
        expect(item).toHaveTextContent("Planned · not built");
        expect(within(item).queryByRole("link")).toBeNull();
        expect(platform.some((li) => li.textContent?.includes(capability.name))).toBe(false);
      } else {
        const item = platform.find((li) => li.textContent?.includes(capability.name))!;
        expect(within(item).getByRole("link")).toHaveAttribute("href", capability.href);
      }
    }
  });

  it("shows evidence as development-cohort figures, with no unsupported clinical bands", () => {
    render(<HomePage />);
    expect(screen.getByText(/Development-cohort results only/)).toBeInTheDocument();
    expect(screen.getByText("A prediction of a future heart attack or any other future event")).toBeInTheDocument();
    expect(screen.queryByText(/^(Low|Moderate|High)( Risk)?$/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/\b(low|moderate|high)[- ]risk\b/i);
  });

  it("labels the anatomical illustration as not representing any person", () => {
    render(<HomePage />);
    expect(screen.getByText(/It is not a model of any person/)).toBeInTheDocument();
  });
});
