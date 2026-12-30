/** What the assistant's screens show, drawn as on his character sheet: his visor, tablet, headset, backpack and badge. */

export type Face = "normal" | "happy" | "excited" | "thinking" | "processing" | "resting" | "serious" | "kind";
type Ctx = CanvasRenderingContext2D;

const GLOW = "#ff6b6b";
/** Made when first drawn: Path2D exists only in a browser. */
let heart: Path2D | undefined;
const heartShape = () => (heart ??= new Path2D("M0 9 C-14 -1 -11 -12 -4.5 -12 C-1.5 -12 0 -9.5 0 -8 C0 -9.5 1.5 -12 4.5 -12 C11 -12 14 -1 0 9 Z"));

function pen(c: Ctx, width: number, color = GLOW, blur = 16) {
  c.lineCap = c.lineJoin = "round";
  c.lineWidth = width;
  c.strokeStyle = c.fillStyle = color;
  c.shadowColor = color;
  c.shadowBlur = blur;
}
function line(c: Ctx, points: readonly (readonly [number, number])[]) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}
/** One heartbeat of an ECG, `w` wide and `h` high, starting at x, y. */
const beat = (x: number, y: number, w: number, h: number) =>
  ([[0, 0], [0.25, 0], [0.33, -0.18], [0.4, 0], [0.46, 0.18], [0.54, -1], [0.63, 0.62], [0.7, 0], [1, 0]] as const).map(([a, b]) => [x + a * w, y + b * h] as const);

/** 512 × 292. lookX and lookY move the face with his gaze. */
export function drawFace(c: Ctx, face: Face, time: number, lookX: number, lookY: number, talking: boolean) {
  const { width: w, height: h } = c.canvas;
  c.shadowBlur = 0;
  const glass = c.createLinearGradient(0, 0, 0, h);
  glass.addColorStop(0, "#22344f");
  glass.addColorStop(1, "#0a1222");
  c.fillStyle = glass;
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(w / 2 + lookX * 46, h / 2 + lookY * 24);
  pen(c, 13);
  const eye = (x: number, blink: boolean) => {
    c.beginPath();
    if (blink) {
      c.moveTo(x - 26, -14);
      c.lineTo(x + 26, -14);
    } else c.arc(x, -4, 30, Math.PI * 1.12, Math.PI * 1.88);
    c.stroke();
  };
  if (face === "normal" && !talking) {
    const pulse = 1 + 0.12 * Math.max(0, Math.sin(time * 6.2)) ** 6;
    line(c, beat(-165, 8, 215, 62));
    c.save();
    c.translate(105, 6);
    c.scale(3.5 * pulse, 3.5 * pulse);
    c.lineWidth = 3.4;
    c.stroke(heartShape());
    c.restore();
  } else if (face === "thinking") {
    c.font = "700 150px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.globalAlpha = 0.72 + 0.28 * Math.sin(time * 5);
    c.fillText("?", 0, 6 + Math.sin(time * 3) * 6);
  } else if (face === "resting") {
    c.font = "700 74px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    ["z", "z", "Z"].forEach((z, i) => {
      c.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.6 - i * 0.9));
      c.fillText(z, -62 + i * 60, 26 - i * 24);
    });
  } else if (face === "serious") {
    for (const x of [-86, 86]) line(c, [[x, -30], [x, 6]]);
    if (talking) {
      c.beginPath();
      c.ellipse(0, 54, 22, 4 + 11 * Math.abs(Math.sin(time * 11)), 0, 0, Math.PI * 2);
      c.fill();
    } else line(c, [[-20, 54], [20, 54]]);
  } else if (face === "kind") {
    // Open, soft eyes under raised brows, and a small smile.
    const shut = time % 4.6 < 0.16;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(side * 84, 2, 17, shut ? 3 : 21, 0, 0, Math.PI * 2);
      c.fill();
      line(c, [[side * 54, -58], [side * 112, -42]]);
    }
    c.beginPath();
    if (talking) {
      c.ellipse(0, 58, 17, 4 + 9 * Math.abs(Math.sin(time * 8)), 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.arc(0, 40, 22, 0.24 * Math.PI, 0.76 * Math.PI);
      c.stroke();
    }
  } else if (face === "processing" && !talking) {
    for (const x of [-86, 86]) line(c, [[x - 30, -10], [x + 30, -10]]);
    line(c, [[-18, 52], [18, 52]]);
  } else if (face === "excited") {
    for (const x of [-90, 90]) {
      const r = 42 + Math.sin(time * 9) * 5;
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const far = i % 2 ? r * 0.3 : r;
        c.lineTo(x + Math.sin(a) * far, -8 - Math.cos(a) * far);
      }
      c.closePath();
      c.fill();
    }
    c.beginPath();
    c.arc(0, 40, 24, 0.15 * Math.PI, 0.85 * Math.PI);
    c.stroke();
  } else {
    const blink = time % 3.7 < 0.13;
    eye(-88, blink);
    eye(88, blink);
    if (talking) {
      // A mouth made of sound: it moves only while his words appear.
      const open = 8 + 20 * Math.abs(Math.sin(time * 11) * Math.sin(time * 4.3 + 1));
      c.beginPath();
      c.ellipse(0, 54, 28, open, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.beginPath();
      c.arc(0, 34, 26, 0.18 * Math.PI, 0.82 * Math.PI);
      c.stroke();
    }
  }
  c.restore();
  // Light on the glass
  c.shadowBlur = 0;
  c.fillStyle = "rgba(255,255,255,.2)";
  c.beginPath();
  c.ellipse(118, 62, 54, 20, -0.42, 0, Math.PI * 2);
  c.fill();
}

export function drawScreen(c: Ctx, kind: "ear" | "pack" | "tablet") {
  const { width: w, height: h } = c.canvas;
  if (kind !== "pack") {
    const back = c.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, kind === "ear" ? "#1b2438" : "#0d5f80");
    back.addColorStop(1, kind === "ear" ? "#0f172a" : "#0a3850");
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
  }
  if (kind === "ear") {
    pen(c, 7);
    return line(c, beat(16, 66, 96, 40));
  }
  if (kind === "pack") {
    pen(c, 9, "#ffd0d0");
    return line(c, beat(20, 136, 216, 70));
  }
  pen(c, 5, "#5ed0ff", 10);
  c.strokeRect(14, 14, w - 28, h - 28);
  c.globalAlpha = 0.7;
  for (const [y, long] of [[52, 130], [74, 90], [96, 110]] as const) line(c, [[40, y], [40 + long, y]]);
  c.globalAlpha = 1;
  c.save();
  c.translate(w / 2, h * 0.53);
  c.scale(9.5, 9.5);
  c.fillStyle = "#ff6b6b";
  c.shadowColor = "#ff6b6b";
  c.shadowBlur = 24;
  c.fill(heartShape());
  c.restore();
  pen(c, 6, "#bff0ff", 8);
  line(c, beat(40, h - 74, w - 80, 34));
}

export function drawEmblem(c: Ctx) {
  c.translate(128, 136);
  c.save();
  c.scale(8, 8);
  c.fillStyle = "#c81e2e";
  c.fill(heartShape());
  c.restore();
  pen(c, 11, "#fff", 0);
  line(c, beat(-78, 0, 156, 44));
}
