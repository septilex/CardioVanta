import { factsOf, partsOf } from "../../../app/explorer/unified/facts";

/** "right-ventricle" → "right ventricle": the ids are the structures' names. */
const nameOf = (id: string) => id.replaceAll("-", " ");
const lowerFirst = (text: string) => text[0].toLowerCase() + text.slice(1);

/**
 * Where blood goes next from a structure, from the same cited facts its information panel shows. Nothing when the
 * facts name no single next structure, so the assistant then stays silent.
 */
export function flowTip(id: string): string | null {
  const sends = factsOf({ id })?.rows.find(([kind]) => kind === "sends")?.[1];
  const [next, ...more] = sends ? partsOf(sends) : [];
  if (!next?.id || more.length) return null;
  return `From the ${nameOf(id)}, blood goes next to the ${lowerFirst(next.text.split(",")[0])}.`;
}
