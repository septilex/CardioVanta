import { SOURCES, type Source, type SourceId } from "../../content/knowledge/sources";
import { longDate } from "./longDate";

function Group({ title, ids }: { title: string; ids: readonly SourceId[] }) {
  if (ids.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {ids.map((id) => {
          const source: Source = SOURCES[id];
          return (
            <li key={id}>
              <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
              <span>{source.publisher}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Where a topic's facts come from: medical sources first, then CardioVanta's own files. */
export function SourcesList({ ids, lastChecked }: { ids: readonly SourceId[]; lastChecked: string }) {
  return (
    <section className="kc-sources" aria-labelledby="sources">
      <h2 id="sources">Sources</h2>
      <Group title="Medical" ids={ids.filter((id) => SOURCES[id].kind === "medical")} />
      <Group title="About CardioVanta’s model" ids={ids.filter((id) => SOURCES[id].kind === "project")} />
      <p>Last checked: <time dateTime={lastChecked}>{longDate(lastChecked)}</time>.</p>
    </section>
  );
}
