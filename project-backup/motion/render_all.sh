#!/bin/bash
# Renders all 5 shots sequentially (niced; the box is shared). Args: samples pct
SAMP=${1:-8}; PCT=${2:-67}
cd /workspace/motion
for k in 1 2 3 4 5; do
  t=$(date +%s)
  ~/apps/blender -b -P intro_cinematic.py -- --shot $k --samples $SAMP --pct $PCT > /workspace/motion/logs/shot$k.log 2>&1
  echo "shot $k done in $(( $(date +%s)-t ))s at $(date +%T)"
done
echo ALLDONE
