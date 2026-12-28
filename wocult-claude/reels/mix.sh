#!/bin/bash
# bash mix.sh <music.mp3> <start second in the music> : puts music and sfx.wav under tmp.mp4 and writes reel.mp4
set -e
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 tmp.mp4); E=$(python3 -c "print(round($D-1.4,2))")
ffmpeg -v error -y -ss "$2" -t "$D" -i "$1" -i sfx.wav -filter_complex "[0:a]afade=t=in:d=0.25,afade=t=out:st=$E:d=1.4[m];[1:a]aformat=channel_layouts=stereo[s];[m][s]amix=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]" -map "[a]" a.wav
ffmpeg -v error -y -i tmp.mp4 -i a.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart reel.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration -of csv=p=0 reel.mp4
ffmpeg -hide_banner -i reel.mp4 -af ebur128=peak=true -f null - 2>&1 | grep -E "^ +(I|LRA|Peak):"
