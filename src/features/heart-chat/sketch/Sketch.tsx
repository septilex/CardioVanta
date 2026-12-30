"use client";

import { Box } from "lucide-react";
import type { ComponentType } from "react";
import Artery from "./Artery";
import Body from "./Body";
import Muscle from "./Muscle";
import { Quiz, Sort, Week } from "./Play";
import Pressure from "./Pressure";
import Pump from "./Pump";
import Rate from "./Rate";
import Rooms from "./Rooms";
import Spark from "./Spark";
import Trace from "./Trace";
import Valve from "./Valve";
import type { DrawingProps } from "./kit";
import "./sketch.css";

export const DRAWINGS: Record<string, ComponentType<DrawingProps>> = { artery: Artery, body: Body, muscle: Muscle, quiz: Quiz, sort: Sort, week: Week, pressure: Pressure, pump: Pump, rate: Rate, rooms: Rooms, spark: Spark, trace: Trace, valve: Valve };

/** The drawing beside what Maya says. `onTouch`: the visitor has started to use it, so she waits. `onHeart` shows the same place on the 3D heart. */
export default function Sketch({ draw, onTouch, onHeart }: { draw: string; onTouch(): void; onHeart?: () => void }) {
  const [name, kind = ""] = draw.split(":");
  const Drawing = DRAWINGS[name];
  if (!Drawing) return null;
  return (
    <section className="sk" aria-label="Interactive drawing" data-drawing={draw}>
      <div className="sk-body" onPointerDownCapture={onTouch} onClickCapture={onTouch} onInputCapture={onTouch}>
        <Drawing key={draw} kind={kind} />
      </div>
      {onHeart && !["quiz", "sort", "week"].includes(name) && (
        <button type="button" className="sk-heart" onClick={onHeart}>
          <Box aria-hidden="true" size={18} /> See it on the 3D heart
        </button>
      )}
    </section>
  );
}
