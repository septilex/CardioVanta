/**
 * TEMPORARY measuring overlay for docs/explorer-performance, shown only with ?perf=1. It owns no animation frame of its
 * own (a 500 ms timer refreshes it), so an idle viewer stays idle while it is open. `window.__hxPerf` holds the renderer.
 */
import type { WebGLRenderer } from "three";

export interface PerfOverlay {
  begin(): void;
  end(): void;
  dispose(): void;
}

export function perfOverlay(renderer: WebGLRenderer, engine: unknown): PerfOverlay | undefined {
  if (!new URLSearchParams(window.location.search).has("perf")) return undefined;
  renderer.info.autoReset = false;
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9999;margin:0;padding:8px;background:#000c;color:#9f9;font:11px/1.35 monospace;pointer-events:none";
  document.body.append(box);
  let frames = 0;
  let started = 0;
  let cpu = 0;
  let worst = 0;
  let last = 0;
  const shown = { calls: 0, triangles: 0 };
  (window as unknown as { __hxPerf?: unknown }).__hxPerf = { renderer, engine, shown };
  const timer = window.setInterval(() => {
    const { memory, programs } = renderer.info;
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    box.textContent = `fps ${frames * 2}  worst ${worst.toFixed(1)} ms  js ${cpu.toFixed(1)} ms\ncalls ${shown.calls}  tris ${shown.triangles}\ngeometries ${memory.geometries}  textures ${memory.textures}  programs ${programs?.length}\nheap ${(heap / 1048576).toFixed(0)} MB`;
    frames = 0;
    worst = 0;
  }, 500);
  return {
    begin() {
      renderer.info.reset();
      started = performance.now();
      if (last && started - last < 500) worst = Math.max(worst, started - last);
      last = started;
    },
    end() {
      frames += 1;
      cpu = performance.now() - started;
      shown.calls = renderer.info.render.calls;
      shown.triangles = renderer.info.render.triangles;
    },
    dispose() {
      window.clearInterval(timer);
      box.remove();
    },
  };
}
