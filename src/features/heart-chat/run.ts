/** Carries out a command with the same functions the page's own buttons use, and says in words what happened. */
import { CASES } from "../../content/cases";
import { SAMPLES, WALL_INFO } from "../../content/ecg";
import { hubInputs } from "../../content/knowledge/hub";
import { FIELDS_OF, askWall, flaggedWalls, getCase, isCurrent, openCase, openEcg, runStage, setCaseValue, setView, type Stage } from "../../lib/caseRecord";
import { heartStage } from "../../lib/heartStage";
import { validateFields } from "../../lib/assessmentValidation";
import { CATEGORICAL_LABELS, FEATURE_METADATA, type FeatureId } from "../../types/generated-features";
import type { Command, Named } from "./engine/understand";

export interface Done {
  text: string;
  href?: { to: string; label: string };
}

const plain = (label: string) => (label === "True" ? "yes" : label === "False" ? "no" : label.toLowerCase());
const shown = (field: FeatureId, value: number) =>
  field in CATEGORICAL_LABELS ? plain(CATEGORICAL_LABELS[field as keyof typeof CATEGORICAL_LABELS][value] ?? String(value)) : [value, FEATURE_METADATA[field].unit].filter(Boolean).join(" ");
const percent = (p: number) => `${Math.round(p * 100)}%`;
const nameOf = (field: FeatureId) => hubInputs[field].label;

/** Runs a stage unless its result already describes the values shown; the probability, or null when it failed. */
async function estimate(stage: Stage): Promise<number | null> {
  if (!isCurrent(stage, getCase())) await runStage(stage);
  const record = getCase();
  return isCurrent(stage, record) ? record[stage]!.probability : null;
}
const failed = (): Done => ({ text: getCase().error ?? "Nothing was calculated. Please try again." });

async function change(field: FeatureId, value: number): Promise<Done> {
  const before = getCase();
  const old = before.values[field];
  const problem = validateFields([field], { ...before.values, [field]: value })[field];
  if (problem) return { text: `I didn't change ${nameOf(field).toLowerCase()}. ${problem}` };
  if (old === value) return { text: `${nameOf(field)} is already ${shown(field, value)} in this case.` };
  // The measurement decides the model: a scan result only exists in the second one.
  const stage: Stage = before.after || !FIELDS_OF.before.includes(field) ? "after" : "before";
  setView("cad");
  const was = await estimate(stage);
  if (was === null) return failed();
  setCaseValue(field, value);
  const now = await estimate(stage);
  if (now === null) return failed();
  // Under one point, rounding alone could turn nothing into "90% to 91%".
  const moved = Math.abs(was - now) < 0.01 ? `barely moves: it is about ${percent(now)} both times` : percent(was) === percent(now) ? `stays at ${percent(now)}` : `goes from ${percent(was)} to ${percent(now)}`;
  const odd = getCase()[stage]!.outside.includes(field) ? " That value is outside the range the model was built on, so treat this estimate with extra care." : "";
  return {
    text: `I changed ${nameOf(field).toLowerCase()} from ${shown(field, old)} to ${shown(field, value)}. The estimate ${stage === "before" ? "before" : "after"} scans ${moved}.${odd} This shows how the model responds, not what would happen to a real person.`,
  };
}

export async function run(command: Command, structures: readonly Named[]): Promise<Done> {
  const stage = heartStage.current;
  const anyHeart = ["part", "beat", "flow", "reset"].includes(command.do);
  if (!stage || !(stage.cases || anyHeart)) {
    // It can't be done on this page: say where it works instead of moving the visitor.
    if (command.do === "part") return { text: "You can see it on the 3D heart.", href: { to: `/explorer?s=${command.id}`, label: "Show it in the Heart Explorer" } };
    return { text: "I can do that in Case Studio.", href: { to: "/case", label: "Open Case Studio" } };
  }
  if (!["set", "run", "case"].includes(command.do)) stage.reveal();
  switch (command.do) {
    case "wall": {
      const { name, where } = WALL_INFO[command.wall];
      askWall(command.wall);
      const flagged = flaggedWalls(getCase()).includes(command.wall);
      return { text: `This is the ${name.toLowerCase()}, in blue. ${where}${flagged ? " The ECG model also flagged it." : ""}` };
    }
    case "part": {
      stage.show(command.id);
      const here = `Here is the ${structures.find((s) => s.id === command.id)!.name.toLowerCase()}.`;
      if (!stage.cases) return { text: here };
      return { text: `${here} If it lies inside the heart, open the Heart Explorer to see it.`, href: { to: `/explorer?s=${command.id}`, label: "Open the Heart Explorer" } };
    }
    case "beat":
      stage.beat(command.on);
      return { text: command.on ? "The heart is beating." : "The heartbeat is paused." };
    case "flow":
      stage.flow(command.on);
      if (stage.opens) return { text: command.on ? "I opened the heart for you. Watch the blood move through its four chambers." : "I closed the heart again." };
      return { text: command.on ? "Blood flow is on." : "Blood flow is off." };
    case "reset":
      stage.show(null);
      return { text: "Here is the whole heart." };
    case "case":
      openCase(command.id);
      stage.show(null);
      return { text: `I opened “${CASES.find((c) => c.id === command.id)!.title}”.` };
    case "ecg": {
      if (!command.sample) {
        setView("ecg");
        return { text: "Here are the sample ECGs. Pick one in the ECG panel." };
      }
      await openEcg(command.sample);
      const { ecg } = getCase();
      const walls = flaggedWalls(getCase()).map((w) => WALL_INFO[w].name.toLowerCase());
      const found = ecg?.error ?? (ecg?.refused ? `${ecg.refused} So the model did not read it.` : walls.length ? `The model flags: ${walls.join(" and ")}.` : "The model flags no wall.");
      return { text: `I opened “${SAMPLES.find((s) => s.id === command.sample)!.title}”. ${found} The doctor's reading is in the ECG panel.` };
    }
    case "run": {
      setView("cad");
      const p = await estimate(command.stage);
      return p === null ? failed() : { text: `The estimate ${command.stage} scans is ${percent(p)}. That is the model's chance of a narrowed coronary artery in this teaching case, not a diagnosis.` };
    }
    case "set":
      return change(command.field, command.value);
  }
}
