#!/usr/bin/env bash
# Builds the two board shots that assemble.sh puts into scenes 2 and 3, from the phone footage
# in docs/video/board/ (raw-b: sign-in approved with USER, raw-a: sign-in rejected with BOOT)
# and the terminal clip scene3/3-board-synced.mp4 (the real run's output, retimed to these cuts).
#
#   video/board-shots.sh ../docs/video
#
# Cut points were read off the footage frame by frame:
#   raw-b  8.75 s request appears, 32.5 s "Signing in SE...", 33.0 s idle (approved)
#   raw-a  0 s request on screen, 2.7 s BOOT pressed, 2.75 s idle (rejected)
# The terminal clip's first output line appears 2.1 s into it, so it is started there.
set -euo pipefail
V="$(cd "${1:?usage: board-shots.sh <docs/video dir>}" && pwd)"
B="$V/board"
FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
BOLD=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
ENC=(-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30 -an)
# Phone footage is 528x1296 portrait: keep the board (800 px tall), shown 1080 tall at the left.
BOARD="crop=528:800:0:200,scale=713:1080,setsar=1"

# Scene 3 (20 s): approve, then reject, with the terminal beside the board.
ffmpeg -loglevel error -y -i "$B/raw-b.mp4" -i "$B/raw-a.mp4" -ss 2.1 -t 20 -i "$V/scene3/3-board-synced.mp4" \
  -f lavfi -i "color=c=0x0d1117:s=1920x1080:r=30:d=20" -filter_complex "
  [0:v]trim=6.75:14.25,setpts=PTS-STARTPTS[a];
  [0:v]trim=30:35,setpts=PTS-STARTPTS[b];
  [1:v]trim=0:7.5,setpts=PTS-STARTPTS[c];
  [a][b][c]concat=n=3:v=1:a=0,fps=30,$BOARD[board];
  [2:v]crop=1060:440:40:40,scale=1047:-2,setsar=1[term];
  [3:v][board]overlay=60:0[l];
  [l][term]overlay=813:(H-h)/2:shortest=1" -t 20 "${ENC[@]}" "$B/board-3.mp4"

# Scene 2 (6 s): the board at rest, with what it is and what its buttons do.
ffmpeg -loglevel error -y -ss 3 -t 6 -i "$B/raw-a.mp4" -f lavfi -i "color=c=0x0d1117:s=1920x1080:r=30:d=6" -filter_complex "
  [0:v]fps=30,$BOARD[board];
  [1:v][board]overlay=60:0,
  drawtext=fontfile=$BOLD:text='EgeKey':fontcolor=0xf0b72f:fontsize=84:x=860:y=330,
  drawtext=fontfile=$FONT:text='ESP32-S3 + NXP SE050 secure element':fontcolor=0xe6edf3:fontsize=40:x=860:y=460,
  drawtext=fontfile=$FONT:text='USER = approve':fontcolor=0x3fb950:fontsize=40:x=860:y=560,
  drawtext=fontfile=$FONT:text='BOOT = reject':fontcolor=0xf85149:fontsize=40:x=860:y=625" \
  -t 6 "${ENC[@]}" "$B/board-2.mp4"

for f in board-2 board-3; do
  printf '%s %ss\n' "$f.mp4" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$B/$f.mp4")"
done
