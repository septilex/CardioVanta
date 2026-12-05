/**
 * Interaction states of the assessment: loading, error and retry, the API's containment response, the result tabs
 * (keyboard), returning to the form, and inactive steps staying out of the keyboard order. The containment switch is
 * opened for this file only; the shipped closed state is covered by containment.test.tsx.
 */
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import Page from "../src/app/assessment/page";
import { predict, ApiError } from "../src/lib/api";
import { RESPONSE, fillSyntheticSample, generateButton, openReview, openStep } from "../testing/assessment";

jest.mock("../src/lib/predictionAvailability", () => ({
  ...jest.requireActual("../src/lib/predictionAvailability"),
  PREDICTION_AVAILABILITY: { enabled: true, notice: "test notice" },
}));

jest.mock("../src/lib/api", () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {
    status?: number;
    code?: string;
    constructor(msg: string, status?: number, code?: string) {
      super(msg);
      this.status = status;
      this.code = code;
    }
  },
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;

beforeEach(() => jest.clearAllMocks());

async function generate() {
  fillSyntheticSample();
  openReview();
  fireEvent.click(generateButton());
  await screen.findByRole("tablist", { name: /Result views/i });
}

describe("Loading state", () => {
  it("marks the form busy and announces that it is waiting, without inventing progress", () => {
    mockPredict.mockImplementationOnce(() => new Promise(() => {}));
    const { container } = render(<Page />);
    fillSyntheticSample();
    openReview();
    expect(screen.getByRole("status")).toHaveTextContent(/All 13 inputs ready/i);
    fireEvent.click(generateButton());
    expect(container.querySelector("form")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent(/Waiting for the model/i);
    expect(container.textContent).not.toMatch(/\d+\s?%/);
  });
});

describe("Errors", () => {
  it('keeps the message on screen and retries the same request on "Try again"', async () => {
    mockPredict.mockRejectedValueOnce(new ApiError("Backend is down", 500)).mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Backend is down");
    fireEvent.click(within(alert).getByRole("button", { name: /Try again/i }));
    await screen.findByRole("tablist", { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(2);
    expect(mockPredict.mock.calls[1][0]).toEqual(mockPredict.mock.calls[0][0]);
  });

  it("treats the API containment response as a pause: notice shown, no retry offered", async () => {
    mockPredict.mockRejectedValueOnce(new ApiError("Predictions are paused (test).", 503, "predictions_temporarily_unavailable"));
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Predictions are paused (test).");
    expect(within(alert).queryByRole("button")).toBeNull();
  });
});

describe("Result", () => {
  it("shows exactly the returned probability, on a continuous scale with no threshold", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    const result = screen.getByRole("region", { name: "Analysis results" });
    expect(within(result).getAllByText("29.8%").length).toBeGreaterThanOrEqual(2);
    expect(result).toHaveTextContent("No validated decision threshold is configured. Probability only.");
    expect(result).toHaveTextContent("There are no bands and no validated cut-off");
    expect(result.textContent).not.toMatch(/\b(low|moderate|high)[- ]risk\b/i);
  });

  it("supports arrow keys, Home and End with a roving tab index; inactive panels are hidden", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Result", "Why", "Technical audit", "Inputs"]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Why" })).toHaveAttribute("aria-selected", "true"));
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Why" }));
    expect(document.getElementById("ax-tabpanel-summary")).toHaveAttribute("hidden");
    expect(document.getElementById("ax-tabpanel-why")).not.toHaveAttribute("hidden");
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Inputs" })).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Result" })).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Result" })).toHaveAttribute("aria-selected", "true");
  });

  it("explains each contribution in text, not only by bar colour and direction", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    fireEvent.click(screen.getByRole("tab", { name: "Why" }));
    const panel = screen.getByRole("tabpanel", { name: "Why" });
    expect(within(panel).getByText("Chest pain type").closest("li")).toHaveTextContent("-0.450, towards CAD absent");
    expect(within(panel).getByText("Major vessels coloured by fluoroscopy").closest("li")).toHaveTextContent("+0.330, towards CAD present");
    expect(panel).toHaveTextContent("not medical causes or a diagnosis");
  });

  it("lists exactly what was sent and which values were synthetic", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    fillSyntheticSample();
    fireEvent.change(screen.getByLabelText("Age"), { target: { value: "61" } });
    openReview();
    fireEvent.click(generateButton());
    await screen.findByRole("tablist", { name: /Result views/i });
    fireEvent.click(screen.getByRole("tab", { name: "Inputs" }));
    const panel = screen.getByRole("tabpanel", { name: "Inputs" });
    expect(within(panel).getByRole("row", { name: /^Age/ })).toHaveTextContent("61 yearsEntered");
    expect(within(panel).getAllByText("Synthetic sample")).toHaveLength(12);
    expect(screen.getByRole("note")).toHaveTextContent("12 of the 13 inputs were synthetic sample values");
  });

  it("returns to the form with the same inputs, and can reopen the last result", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    fillSyntheticSample();
    fireEvent.change(screen.getByLabelText("Age"), { target: { value: "61" } });
    openReview();
    fireEvent.click(generateButton());
    await screen.findByRole("tablist", { name: /Result views/i });
    fireEvent.click(screen.getByRole("button", { name: /Edit inputs/i }));
    await waitFor(() => expect(screen.getByLabelText("Age")).toHaveValue(61));
    fireEvent.click(screen.getByRole("button", { name: /View last result/i }));
    await screen.findByRole("tablist", { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(1);
  });
});

describe("Keyboard order", () => {
  it("keeps inactive steps and the hidden submit button out of the tab order", () => {
    const { container } = render(<Page />);
    const steps = container.querySelectorAll("fieldset.ax-fields");
    expect(steps).toHaveLength(4);
    expect(steps[0]).not.toHaveAttribute("hidden");
    [steps[1], steps[2], steps[3]].forEach((s) => expect(s).toHaveAttribute("hidden"));
    expect(container.querySelector(".ax-submit")).toHaveAttribute("hidden");
    openStep(/Step 04: Imaging/);
    expect(steps[3]).not.toHaveAttribute("hidden");
    expect(steps[0]).toHaveAttribute("hidden");
    openReview();
    expect(container.querySelector(".ax-submit")).not.toHaveAttribute("hidden");
    expect(container.querySelector(".ax-review")).not.toHaveAttribute("hidden");
  });

  it("marks the current step for assistive technology", () => {
    render(<Page />);
    expect(screen.getByRole("button", { name: /Step 01: Profile and symptoms/ })).toHaveAttribute("aria-current", "step");
    openStep(/Step 03: Exercise test/);
    expect(screen.getByRole("button", { name: /Step 03: Exercise test/ })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: /Step 01: Profile and symptoms/ })).not.toHaveAttribute("aria-current");
  });
});
