#!/bin/bash
# ffprobe + blackdetect for every CUT_RaceIntro_*_02.mp4, then a 4-stills-per-race contact sheet.
cd /workspace/cutscenes
SHEET=/workspace/renders/race_intro/contact.png; TMP=/workspace/renders/race_intro/_contact; mkdir -p $TMP; rm -f $TMP/*.png
rows=()
for R in BlueAvian Reptilian Nordic Mantis; do
  F=CUT_RaceIntro_${R}_02.mp4; [ -f $F ] || { echo "$R: missing"; continue; }
  echo "== $F"; ffprobe -v error -show_entries format=duration:stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_frames,channels,sample_rate -of compact $F
  echo -n "atom order: "; python3 -c "import sys;d=open(sys.argv[1],'rb').read(4000000);print('moov-first (faststart)' if d.find(b'moov')<d.find(b'mdat') else 'mdat-first')" $F
  echo -n "blackdetect: "; ffmpeg -hide_banner -i $F -vf blackdetect=d=0.03:pix_th=0.10 -an -f null - 2>&1 | grep -o 'black_start.*' | tr '\n' ' '; echo
  echo -n "audio md5 _01 vs _02: "; for v in 01 02; do ffmpeg -v error -i CUT_RaceIntro_${R}_$v.mp4 -map 0:a -c copy -f md5 - ; done | tr '\n' ' '; echo
  ffmpeg -v error -y -i $F -vf "select='eq(n\,45)+eq(n\,110)+eq(n\,150)+eq(n\,215)',scale=480:270,drawtext=fontfile=/usr/share/fonts/truetype/sand-box/google/Rajdhani/Rajdhani-SemiBold.ttf:text='${R}  %{n}':x=8:y=6:fontsize=20:fontcolor=white@0.8,tile=4x1" -frames:v 1 $TMP/$R.png
  rows+=($TMP/$R.png)
done
n=${#rows[@]}; ins=""; fl=""; for i in $(seq 0 $((n-1))); do ins="$ins -i ${rows[$i]}"; fl="$fl[$i]"; done
ffmpeg -v error -y $ins -filter_complex "${fl}vstack=$n" $SHEET && echo "contact sheet: $SHEET"
