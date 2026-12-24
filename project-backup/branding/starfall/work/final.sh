#!/bin/bash
set -e
B=~/apps/blender; D=/workspace/branding/starfall
nice -n 15 $B -b -P $D/starfall_logo.py -- --mode word --res 4400 --samples 96 --out $D/work/word_raw.png --blend $D/starfall_logo.blend 2>&1 | grep -E "WROTE|Error" 
nice -n 15 $B -b -P $D/starfall_logo.py -- --mode icon --res 1024 --samples 96 --out $D/work/icon_raw.png --blend $D/starfall_icon.blend 2>&1 | grep -E "WROTE|Error"
echo DONE
