#!/bin/bash
# two-pass VP9 at a target bitrate, BT.709 tagged, alpha kept
cd /workspace/branding/starfall/v2/work
BR=$1; OUT=$2
VF="scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuva420p"
nice -n 15 ffmpeg -v error -y -framerate 30 -i reveal_frames/r_%04d.png -vf "$VF" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v $BR -pass 1 -passlogfile enc/pl_$BR -auto-alt-ref 0 -cpu-used 4 -row-mt 1 -threads 3 -g 60 -f webm /dev/null && \
nice -n 15 ffmpeg -v error -y -framerate 30 -i reveal_frames/r_%04d.png -vf "$VF" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v $BR -pass 2 -passlogfile enc/pl_$BR -auto-alt-ref 0 -cpu-used 1 -row-mt 1 -threads 3 -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv $OUT && echo DONE $BR
