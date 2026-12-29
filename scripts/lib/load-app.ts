/** Lets a Node script import the app's own TypeScript and JSON (Node 22.18+). */
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import ts from "typescript";

type Next = (specifier: string, context: unknown) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks(hooks: Record<"resolve" | "load", (specifier: string, context: unknown, next: Next) => unknown>): void };
registerHooks({
  // The app's imports have no file extension; a folder means its index.
  resolve(specifier, context, next) {
    if (!/^\.\.?\//.test(specifier) || /\.(ts|json)$/.test(specifier)) return next(specifier, context);
    try {
      return next(`${specifier}.ts`, context);
    } catch {
      return next(`${specifier}/index.ts`, context);
    }
  },
  // Node can only remove types; this one file of the app has TypeScript that must be rewritten.
  load: (url, context, next) => url.endsWith("/lib/api.ts") ? { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText } : (url.endsWith(".json") ? next(url, { ...(context as object), importAttributes: { type: "json" } }) : next(url, context)),
});

export const load = async <T>(file: string): Promise<T> => (await import(new URL(`../../src/${file}`, import.meta.url).href)) as T;
