#!/bin/bash
# STARFALL intro encode: comped frames + audio track copied untouched from CUT_Intro_02_Scored.mp4 (no level changes).
# Same video chain as encode.sh. Outputs CUT_Intro_03.mp4 + CUT_Intro_03_web.mp4 (never touches _02).
set -e
CUT=/workspace/cutscenes
nice -n 15 ffmpeg -y -hide_banner -framerate 30 -i /workspace/renders/intro_comp/f_%04d.png \
  -i $CUT/CUT_Intro_02_Scored.mp4 -map 0:v -map 1:a \
  -vf "vignette=angle=PI/5:mode=forward,noise=alls=5:allf=t,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -pix_fmt yuv420p \
  -c:a copy -t 20 -movflags +faststart $CUT/CUT_Intro_03.mp4
nice -n 15 ffmpeg -y -hide_banner -i $CUT/CUT_Intro_03.mp4 -map 0:v -map 0:a \
  -c:v libx264 -preset medium -crf 20 -maxrate 12M -bufsize 24M -pix_fmt yuv420p -c:a copy -movflags +faststart $CUT/CUT_Intro_03_web.mp4
