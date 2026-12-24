#!/bin/bash
cd /workspace/motion
while kill -0 475504 2>/dev/null; do sleep 30; done
python3 race_intro_titles.py Reptilian > logs/race_intro/Reptilian_comp.log 2>&1 && ./encode_race_intro.sh Reptilian >> logs/race_intro/chain.log 2>&1
for pair in "3 Nordic" "4 Mantis"; do set -- $pair
  t=$(date +%s); nice -n 15 ~/apps/blender -b -t 4 -P intro_cinematic.py -- --shot $1 --race-intro --samples 10 --pct 50 --engine cycles --threads 4 > logs/race_intro/$2.log 2>&1
  echo "$2 exit $? in $(( $(date +%s)-t ))s" >> logs/race_intro/times.log
  python3 race_intro_titles.py $2 > logs/race_intro/$2_comp.log 2>&1 && ./encode_race_intro.sh $2 >> logs/race_intro/chain.log 2>&1
done
./verify_race_intros.sh > logs/race_intro/verify.log 2>&1
echo CHAIN_DONE >> logs/race_intro/chain.log
