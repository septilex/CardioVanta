"""Stage 2: hollow great vessels opening into their chambers. Reads 01_sourced.blend, writes 02_vessels.blend.
See vessels.py for the method."""
import os
import sys
import time

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import log, open_blend, save  # noqa: E402
import vessels  # noqa: E402

open_blend("01_sourced.blend")
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("cavity-")}
cav = {k: bpy.data.objects["cavity-" + k] for k in ("ra", "la", "rv", "lv")}
t0 = time.time()
vessels.process(objs, cav)
log("vessels done in", round(time.time() - t0, 1), "s")
save("02_vessels.blend")
