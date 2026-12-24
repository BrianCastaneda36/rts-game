#!/bin/bash
# usage: q.sh name res samples [blender args...]  -> work/name_dark.png (post: nocrop)
n=$1; r=$2; sm=$3; shift 3
B=~/apps/blender; D=/workspace/branding/starfall/v2
nice -n 15 $B -b -P $D/starfall_logo.py -- --res $r --samples $sm --out $D/work/$n.png "$@" 2>&1 | grep -E "WROTE|Error|Traceback|line [0-9]"
