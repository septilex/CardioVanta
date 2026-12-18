"""Markdown table of one or two result files: python table.py before.json [after.json]"""
import json, sys
R = [json.load(open(f))["results"] for f in sys.argv[1:]]
N = {"load": "1. Load until the heart shows", "idle": "2. Idle 5 s", "orbit": "3. Orbit by drag", "hover": "4. Hover", "sidebar": "5. Five sidebar items", "inspect": "6. Select, Isolate, back", "modes": "7. Outside, Inside, Cut, Outside (first use)", "modes2": "7b. The same again", "repeat": "20 quick clicks"}
C = [("FPS while moving", "fpsMoving"), ("Worst frame ms", "worst"), ("Tasks >50 ms", "longTasks"), ("Longest ms", "longestTask"), ("Click to paint ms", "responses"), ("React commits", "commits"), ("Draw calls", "callsMedian"), ("Triangles", "trisMedian"), ("Shaders built", "links"), ("Requests", "requests")]
def cell(r, k):
    v = r[k]
    if k == "responses": return "n/a" if not v else (f"{min(v)}-{max(v)}" if len(v) > 3 else ", ".join(map(str, v)))
    if k == "requests": return str(len(v))
    if k == "trisMedian": return f"{v/1e6:.2f} M"
    return "n/a" if v is None else str(v)
print("| Interaction | " + " | ".join(c for c, _ in C) + " |\n|" + " --- |" * (len(C) + 1))
for k, n in N.items():
    print(f"| {n} | " + " | ".join(" → ".join(cell(r[k], f) for r in R) for _, f in C) + " |")
