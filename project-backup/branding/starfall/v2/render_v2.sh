#!/bin/bash
# Re-render the v2 raw passes (shared CPU: nice -n 15, 4 threads).
B=~/apps/blender; D=/workspace/branding/starfall/v2; W=$D/work
COMMON="--view AgX --look Punchy --under 150 --threads 4"
GOLD="--gold_lo 1.0,0.40,0.06 --gold_hi 1.0,0.58,0.15 --gold_top 1.0,0.74,0.36 --gold_gain 1.35"
R() { nice -n 15 $B -b -P $D/starfall_logo.py -- "$@" 2>&1 | grep -E "WROTE|Error|Traceback"; }
case "$1" in
 word)  R --mode word --res 4400 --samples 96 --out $W/word_raw.png --blend $W/starfall_logo.blend $COMMON $GOLD --exposure 1.0 --hdri_strength 0.9 --gm_metal 0.9 --halo_pow 1.8 --halo_gain 1.8 ;;
 large) R --mode icon --size large --res 1024 --samples 128 --out $W/icon_raw.png --blend $W/starfall_icon.blend $COMMON $GOLD --exposure 0.8 --hdri_strength 0.6 --gm_metal 0.9 --gold_metal 0.92 --keyscale 0.75 --halo_pow 1.8 --halo_gain 1.8 ;;
 mid)   R --mode icon --size mid --res 768 --samples 96 --out $W/icon_mid_raw.png $COMMON $GOLD --exposure 0.8 --hdri_strength 0.6 --gm_metal 0.8 --gold_metal 0.85 --keyscale 0.6 --halo_pow 1.8 --halo_gain 1.8 ;;
 small) SF_ANG=24 SF_CUT=0.08 SF_EXTRUDE=0.04 SF_TILT=0 SF_FRAME=1.1 SF_BEVEL=0.02 R --mode icon --size small --res 768 --samples 96 --out $W/icon_small_raw.png $COMMON --gold_lo 1.0,0.48,0.08 --gold_hi 1.0,0.62,0.17 --gold_top 1.0,0.72,0.34 --gold_gain 1.25 --exposure 0.95 --hdri_strength 0.8 --gm_metal 0.55 --gold_metal 0.8 --keyscale 0.5 --halo_pow 1.8 --halo_gain 2.2 ;;
esac
