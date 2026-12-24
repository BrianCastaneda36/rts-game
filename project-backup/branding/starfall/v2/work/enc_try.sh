#!/bin/bash
cd /workspace/branding/starfall/v2/work
for opt in "42 1" "48 1" "52 1"; do set -- $opt
nice -n 15 ffmpeg -v error -y -framerate 30 -i reveal_frames/r_%04d.png -vf "scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuva420p" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf $1 -cpu-used $2 -row-mt 1 -threads 3 -auto-alt-ref 0 -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv enc/c$1.webm
done
