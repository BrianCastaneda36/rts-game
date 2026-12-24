#!/bin/bash
# Final encode: comped frames + Sound Board Specialist's scored stem (levels untouched: plain AAC encode)
set -e
ffmpeg -y -hide_banner -framerate 30 -i /workspace/renders/intro_comp/f_%04d.png \
  -i /workspace/cutscenes/audio/CUT_Intro_01.ogg \
  -map 0:v -map 1:a \
  -vf "vignette=angle=PI/5:mode=forward,noise=alls=5:allf=t,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -pix_fmt yuv420p \
  -c:a aac -b:a 256k -ar 48000 -t 20 -movflags +faststart \
  /workspace/cutscenes/CUT_Intro_02.mp4
