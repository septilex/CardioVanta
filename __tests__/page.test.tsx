/**
 * The V2 assessment: an empty form, an explicit synthetic sample, a review step, then one request.
 * The containment switch is opened for this file only; the shipped closed state is in containment.test.tsx.
 */
import React from "react";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import Page from "../src/app/assessment/page";
import { predict, ApiError } from "../src/lib/api";
import { SAMPLE_PROFILE } from "../src/features/assessment/fields";
import { RESPONSE, fillSyntheticSample, generateButton, openReview } from "../testing/assessment";

jest.mock("../src/lib/predictionAvailability", () => ({
  ...jest.requireActual("../src/lib/predictionAvailability"),
  PREDICTION_AVAILABILITY: { enabled: true, notice: "test notice" },
}));

jest.mock("../src/lib/api", () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {
    status?: number;
    constructor(msg: string, status?: number) {
      super(msg);
      this.status = status;
    }
  },
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;

const LABELS = [
  "Age", "Sex", "Chest pain type", "Resting blood pressure", "Serum cholesterol", "Fasting blood sugar above 120 mg/dl",
  "Resting ECG result", "Maximum heart rate achieved", "Exercise-induced angina", "ST depression induced by exercise",
  "Slope of the peak exercise ST segment", "Major vessels coloured by fluoroscopy", "Thallium stress test result",
];

describe("Assessment form", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders all 13 inputs, each with a label, and starts empty", () => {
    render(<Page />);
    for (const label of LABELS) {
      const control = screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement;
      expect(control.value).toBe("");
    }
    expect(screen.queryByText(/synthetic sample data/i)).toBeNull();
  });

  it("marks sample values as synthetic until the person changes them", () => {
    render(<Page />);
    fillSyntheticSample();
    expect(screen.getByRole("note")).toHaveTextContent("All 13 values are synthetic sample data");
    expect(screen.getByLabelText("Age")).toHaveValue(45);
    fireEvent.change(screen.getByLabelText("Age"), { target: { value: "58" } });
    expect(screen.getByRole("note")).toHaveTextContent("12 of 13 values are synthetic sample data");
  });

  it("triggers POST /api/v1/predict with correct data and no threshold when Generate estimate is clicked", async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());
    expect(screen.getAllByText(/Generating estimate/i).length).toBeGreaterThan(0);

    await waitFor(() => expect(mockPredict).toHaveBeenCalledTimes(1));
    const sent = mockPredict.mock.calls[0][0];
    expect(Object.keys(sent)).toHaveLength(13);
    expect(sent).toEqual(SAMPLE_PROFILE);
    expect(sent).not.toHaveProperty("threshold");
  });

  it("renders the probability, threshold status, range warning and explanation, and says the inputs were synthetic", async () => {
    mockPredict.mockResolvedValueOnce({
      ...RESPONSE,
      prediction: { probability: 0.85, threshold_applied: null, class: null, threshold_status: "No threshold applied" },
      development_range_warning: { outside_development_range: true, features: ["age"], note: "Age is out of range" },
    });
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());

    await screen.findByRole("tablist", { name: /Result views/i });
    expect(screen.getAllByText(/85\.0/).length).toBeGreaterThan(0);
    expect(screen.getByText(/No threshold applied/i)).toBeInTheDocument();
    expect(screen.getByText(/Features outside observed development-data range: Age/i)).toBeInTheDocument();
    expect(screen.getByText(/not a diagnosis or a prediction of future cardiovascular events/i)).toBeInTheDocument();
    expect(screen.getByText(/This result is for the synthetic sample profile/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Technical audit" }));
    expect(screen.getByText(/Audit note for test/i)).toBeVisible();
  });

  it("renders error state on API failure", async () => {
    mockPredict.mockRejectedValueOnce(new ApiError("Backend is down"));
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/Backend is down/i);
  });

  it("ignores repeated clicks while a request is pending", () => {
    mockPredict.mockImplementationOnce(() => new Promise(() => {}));
    render(<Page />);
    fillSyntheticSample();
    openReview();
    const button = generateButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(mockPredict).toHaveBeenCalledTimes(1);
  });

  it("clears state when reset is clicked during loading", async () => {
    let signal: AbortSignal | undefined;
    mockPredict.mockImplementationOnce((_data, s) => {
      signal = s;
      return new Promise(() => {});
    });
    render(<Page />);
    fillSyntheticSample();
    openReview();
    fireEvent.click(generateButton());
    expect(screen.getAllByText(/Generating estimate/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Clear all/i }));
    await waitFor(() => expect(screen.queryByText(/Generating estimate/i)).not.toBeInTheDocument());
    expect(signal?.aborted).toBe(true);
    expect(screen.getByLabelText("Age")).toHaveValue(null);
    expect(screen.queryByText(/synthetic sample data/i)).toBeNull();
  });

  it("handles abort timeout gracefully", async () => {
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      mockPredict.mockImplementationOnce((_data, s) => {
        signal = s;
        return new Promise(() => {});
      });
      render(<Page />);
      fillSyntheticSample();
      openReview();
      fireEvent.click(generateButton());

      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });
      expect(screen.getByRole("status")).toHaveTextContent(/waking up/i);

      await act(async () => {
        jest.advanceTimersByTime(70_000);
      });
      expect(within(screen.getByRole("alert")).getByText(/took too long to respond/i)).toBeInTheDocument();
      expect(signal?.aborted).toBe(true);
      expect(generateButton()).not.toBeDisabled();
    } finally {
      jest.useRealTimers();
    }
  });
});
