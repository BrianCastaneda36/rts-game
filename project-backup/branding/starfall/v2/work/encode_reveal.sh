#!/bin/bash
# Encode the reveal frames. Colour is tagged BT.709 and converted with the BT.709 matrix so browsers (which assume 709
# for HD) show the same hue as the PNG frames.
cd /workspace/branding/starfall/v2/work
V=/workspace/branding/starfall/v2
nice -n 15 ffmpeg -v error -y -framerate 30 -i reveal_frames/r_%04d.png \
  -vf "scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuva420p" \
  -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 24 -auto-alt-ref 0 -row-mt 1 -threads 3 -g 60 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv $V/starfall_logo_reveal.webm && echo WEBM_OK
nice -n 15 ffmpeg -v error -y -f lavfi -i color=c=black:s=1920x1080:r=30 -framerate 30 -i reveal_frames/r_%04d.png \
  -filter_complex "[0][1]overlay=format=auto:shortest=1,scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuv420p" \
  -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart -t 4 $V/starfall_logo_reveal.mp4 && echo MP4_OK
