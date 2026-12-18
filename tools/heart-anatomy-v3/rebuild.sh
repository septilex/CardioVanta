#!/bin/bash
# rebuild.sh <stage.blend>: export, manifest
set -e
V="/c/AntiGravity Projects/CardioVanta-heart-anatomy-v3"
W="C:/AntiGravity Projects/CardioVanta-heart-anatomy-v3/assets-source/work"
cd "$V/tools/heart-anatomy-v3" && python -I registry.py >/dev/null
cd "$V/tools/heart-anatomy-v3/blender" && /c/Tools/Blender-5.2.5/blender.exe -b --factory-startup --python export.py -- "$1" "$W/stage.glb" "$W/stage-parts.json" 2>&1 | grep -E "\[v3\]|Error|Traceback|line [0-9]+"
cd "$V" && node tools/heart-anatomy-v3/manifest.mjs assets-source/work/stage.glb assets-source/work/stage-parts.json
