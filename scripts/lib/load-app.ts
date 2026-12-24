/** Lets a Node script import the app's own TypeScript and JSON (Node 22.18+). */
import * as nodeModule from "node:module";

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
  load: (url, context, next) => (url.endsWith(".json") ? next(url, { ...(context as object), importAttributes: { type: "json" } }) : next(url, context)),
});

export const load = async <T>(file: string): Promise<T> => (await import(new URL(`../../src/${file}`, import.meta.url).href)) as T;
