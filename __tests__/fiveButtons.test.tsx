import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { CanonicalViewportProps } from "../src/app/explorer/unified/CanonicalViewport";
import { UnifiedExplorer } from "../src/app/explorer/unified/UnifiedExplorer";
import { viewOf } from "../src/app/explorer/unified/content";
import { heartStage } from "../src/lib/heartStage";

let shown: CanonicalViewportProps;
const viewer = { setBeat: jest.fn(), setFlow: jest.fn(), zoom: jest.fn(), resetView: jest.fn(), select: jest.fn() };
jest.mock("next/dynamic", () => () => function Viewport(props: CanonicalViewportProps) {
  shown = props;
  props.controlsRef!.current = viewer as never;
  return null;
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, "", "/explorer");
  render(<UnifiedExplorer />);
  act(() => shown.onState!("ready"));
});

describe("Heart Explorer: five buttons", () => {
  it("starts beating at the resting rate, and freezes, scrubs and changes rate", () => {
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 1, playing: true });
    press("Freeze");
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 1, playing: false });
    press("Play");
    fireEvent.change(screen.getByLabelText("Heart rate"), { target: { value: "144" } });
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 2, playing: true });
    fireEvent.change(screen.getByLabelText("One heartbeat"), { target: { value: "20" } });
    expect(viewer.setBeat).toHaveBeenCalledWith({ phase: 0.2 });
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("opens the heart and lets the blood flow in slow motion", () => {
    press("Blood");
    expect(shown.cut).toBe("four-chamber");
    expect(viewer.setFlow).toHaveBeenLastCalledWith("chambers", true);
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 0.25, playing: true });
    press("Slow motion");
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 1, playing: true });
    press("Beat");
    expect(shown.cut).toBeNull();
    expect(viewer.setFlow).toHaveBeenLastCalledWith("chambers", false);
  });

  it("takes layers off and lets the heart rest", () => {
    press("Layers");
    expect(viewer.setBeat).toHaveBeenLastCalledWith(expect.objectContaining({ settle: true }));
    press("Only muscle");
    expect(shown.layers).toMatchObject({ fat: false, coronary: false });
    press("Wiring");
    expect(shown.layers.conduction).toBe(true);
    expect(shown.group).toContain("sa-node");
    press("Beat");
    expect(shown.group).toBeNull();
    expect(shown.layers.conduction).toBe(false);
  });

  it("opens each view of the inside", () => {
    press("Open");
    press("Valves");
    expect(shown.cut).toBe("valve-plane");
    expect(screen.getByRole("heading", { name: "The four valves" })).toBeInTheDocument();
  });

  it("finds any part by name, opens the heart for one inside it, and tells more", () => {
    press("Find");
    expect(shown.pins).toHaveLength(8);
    const field = screen.getByRole("combobox");
    fireEvent.focus(field);
    expect(within(document.getElementById("fx-parts")!).getAllByRole("button")).toHaveLength(103);
    fireEvent.change(field, { target: { value: "moderator" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(shown.selectedId).toBe("moderator-band");
    expect(shown.cut).toBe(viewOf("moderator-band"));
    press("More");
    expect(screen.getByRole("complementary")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("names a part pressed on the beating heart, but leaves the flowing blood alone", () => {
    act(() => shown.onSelect("left-ventricle"));
    expect(screen.getByRole("button", { name: "Find" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Left ventricle" })).toBeInTheDocument();
    press("Blood");
    act(() => shown.onSelect("left-ventricle"));
    expect(shown.selectedId).toBeNull();
    expect(viewer.select).toHaveBeenLastCalledWith(null);
  });

  it("does what the assistant asks", () => {
    act(() => heartStage.current!.flow(true));
    expect(shown.cut).toBe("four-chamber");
    act(() => heartStage.current!.show("ascending-aorta"));
    expect(shown.selectedId).toBe("ascending-aorta");
    act(() => heartStage.current!.beat(false));
    expect(viewer.setBeat).toHaveBeenLastCalledWith({ speed: 1, playing: false });
  });

  it("credits the model it shows", () => {
    press("About this heart");
    expect(screen.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", expect.stringContaining("creativecommons.org"));
  });
});
