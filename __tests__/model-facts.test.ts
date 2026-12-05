/**
 * The site must describe the model the API serves. backend/app/core/config.py names it; src/domain/model.ts imports
 * that registry entry's metadata. If someone changes one without the other, this test fails.
 */
import fs from "node:fs";
import path from "node:path";
import { SERVED_MODEL, sourceUrl } from "../src/domain/model";
import { CONTRACT_VERSION, OUTCOME } from "../src/types/generated-features";

const config = fs.readFileSync(path.resolve(__dirname, "../backend/app/core/config.py"), "utf8");
const setting = (name: string) => new RegExp(`${name}: str = "([^"]+)"`).exec(config)?.[1];

test("the web app describes the model version the API serves", () => {
  expect(SERVED_MODEL.id).toBe(setting("MODEL_ID"));
  expect(SERVED_MODEL.version).toBe(setting("MODEL_VERSION"));
});

test("served model facts agree with the generated contract", () => {
  expect(SERVED_MODEL.contractVersion).toBe(CONTRACT_VERSION);
  expect(SERVED_MODEL.outcome).toBe(OUTCOME.id);
  expect(SERVED_MODEL.developmentRows).toBe(242);
  expect(SERVED_MODEL.calibrationMethod).toBe("sigmoid");
});

test("model cards link to files that exist on the main branch", () => {
  for (const url of [SERVED_MODEL.modelCard, SERVED_MODEL.evaluatedModelCard]) {
    const rel = url.replace(sourceUrl(""), "");
    expect(fs.existsSync(path.resolve(__dirname, "..", rel))).toBe(true);
  }
});
