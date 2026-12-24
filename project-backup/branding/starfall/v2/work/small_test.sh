#!/bin/bash
# small_test.sh name [env assignments...] -- [blender args]
n=$1; shift
B=~/apps/blender; D=/workspace/branding/starfall/v2
envs=(); while [ "$1" != "--" ]; do envs+=("$1"); shift; done; shift
env "${envs[@]}" nice -n 15 $B -b -P $D/starfall_logo.py -- --mode icon --size small --res 768 --samples 48 --out $D/work/$n.png --view AgX --look Punchy --under 150 --threads 4 --halo_pow 1.8 --halo_gain 1.8 "$@" 2>&1 | grep -E "Error|Traceback"
