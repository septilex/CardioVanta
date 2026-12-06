import fs from 'fs';
import path from 'path';
import { EMPTY_VALUES, STAGES } from '../src/app/assessment/studio/fields';

type SchemaFeature = { name: string; type: string; allowed_values?: unknown[] };

describe('Frontend Contract Verification', () => {
  let schema: { feature_count: number; features: SchemaFeature[] };

  beforeAll(() => {
    const schemaPath = path.resolve(__dirname, '../configs/feature_schema.json');
    const fileContent = fs.readFileSync(schemaPath, 'utf-8');
    schema = JSON.parse(fileContent);
  });

  it('verifies that feature_schema.json has exactly 13 features', () => {
    expect(schema.feature_count).toBe(13);
    expect(schema.features.length).toBe(13);
  });

  it('verifies that the assessment form has exactly the 13 fields defined in the schema', () => {
    const initialDataKeys = Object.keys(EMPTY_VALUES);
    expect(initialDataKeys.length).toBe(13);

    const schemaFeatureNames = schema.features.map((f) => f.name);
    
    // Check all keys in initialData are in schema
    initialDataKeys.forEach((key) => {
      expect(schemaFeatureNames).toContain(key);
    });

    // Check all schema features are in initialData
    schemaFeatureNames.forEach((name: string) => {
      expect(initialDataKeys).toContain(name);
    });
  });

  it('verifies that the four stages cover every schema feature exactly once and start empty', () => {
    const staged = STAGES.flatMap((s) => s.fieldKeys);
    expect([...staged].sort()).toEqual(schema.features.map((f) => f.name).sort());
    expect(new Set(staged).size).toBe(13);
    expect(STAGES.map((s) => s.fieldKeys.length)).toEqual([2, 4, 4, 3]);
    schema.features.forEach((feature) => {
      expect(Number.isNaN(EMPTY_VALUES[feature.name as keyof typeof EMPTY_VALUES])).toBe(true);
    });
  });
});
