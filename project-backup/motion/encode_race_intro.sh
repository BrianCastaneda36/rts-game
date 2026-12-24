#!/bin/bash
# Encode CUT_RaceIntro_<Race>_02.mp4: comped 1080p frames + the CURRENT _01 file's audio, stream-copied
# (Sound Board Specialist's -16 LUFS stereo mix; no re-encode, no level change). Usage: encode_race_intro.sh <Race>
set -e
R=$1
SRC=/workspace/renders/race_intro/${R}_comp
OUT=/workspace/cutscenes/CUT_RaceIntro_${R}_02.mp4
nice -n 15 ffmpeg -y -hide_banner -loglevel error -framerate 30 -i $SRC/f_%04d.png \
  -i /workspace/cutscenes/CUT_RaceIntro_${R}_01.mp4 \
  -map 0:v:0 -map 1:a:0 -frames:v 240 \
  -vf "vignette=angle=PI/5:mode=forward,noise=alls=4:allf=t,format=yuv420p" \
  -c:v libx264 -preset slow -crf 18 -profile:v high -pix_fmt yuv420p -r 30 -threads 4 \
  -c:a copy -t 8.0 -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate,nb_frames,channels,duration -of compact "$OUT"
