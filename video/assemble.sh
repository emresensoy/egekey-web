#!/usr/bin/env bash
# Assembles the demo video draft from docs/video (cards, panel clip, scene 5 and 6 clips).
# The board shots (scenes 2 and 3) are slates until they are filmed: put board-2.mp4 and
# board-3.mp4 in docs/video/board/ and they replace the slates (trimmed to the slot length).
#
#   video/assemble.sh <docs/video dir>
# Writes egekey-demo-draft.mp4 (captions burned in, picture shrunk to leave a caption band)
# and egekey-demo-clean.mp4 (full frame, no captions, for a voice-over); narration.srt fits both.
set -euo pipefail
V=$(cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
SRT="$HERE/narration.srt"
FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
TMP=$(mktemp -d)
[ -n "${KEEP:-}" ] && echo "keeping $TMP" || trap 'rm -rf "$TMP"' EXIT
ENC=(-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30 -an)
FIT="scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0d1117,setsar=1,fps=30"
n=0
seg() { n=$((n + 1)); o=$(printf '%s/%02d.mp4' "$TMP" "$n"); } # sets $o (no subshell: n must persist)
list() { echo "file '$1'" >> "$TMP/list.txt"; }

card() { # image seconds
  local o; seg
  ffmpeg -loglevel error -y -loop 1 -t "$2" -i "$V/cards/$1" -vf "$FIT" "${ENC[@]}" "$o"; list "$o"
}
clip() { # file [extra filter] [overlay png, shown for the first 5 s while the terminal bottom is still empty]
  local o; seg
  if [ -n "${3:-}" ]; then
    ffmpeg -loglevel error -y -i "$V/$1" -i "$V/cards/$3" -filter_complex "[0:v]${2:-null},$FIT[b];[b][1:v]overlay=0:0:enable='lt(t,5)'" "${ENC[@]}" "$o"
  else
    ffmpeg -loglevel error -y -i "$V/$1" -vf "${2:-null},$FIT" "${ENC[@]}" "$o"
  fi
  list "$o"
}
board() { # scene seconds title detail
  local o; seg
  if [ -f "$V/board/board-$1.mp4" ]; then
    ffmpeg -loglevel error -y -i "$V/board/board-$1.mp4" -t "$2" -vf "$FIT" "${ENC[@]}" "$o"
  else
    printf '%s' "$3" > "$TMP/t$1"; printf '%s' "$4" > "$TMP/d$1"
    ffmpeg -loglevel error -y -f lavfi -i "color=c=0x0d1117:s=1920x1080:d=$2:r=30" -vf \
      "drawtext=fontfile=$FONT:textfile=$TMP/t$1:fontcolor=0xf0b72f:fontsize=64:x=(w-tw)/2:y=h/2-90,drawtext=fontfile=$FONT:textfile=$TMP/d$1:fontcolor=0x8b949e:fontsize=34:x=(w-tw)/2:y=h/2+10" \
      "${ENC[@]}" "$o"
  fi
  list "$o"
}

card title.png 4
card problem.png 12
board 2 6 "BOARD SHOT (scene 2)" "Hold up the EgeKey board: screen, USER = approve, BOOT = reject"
card diagram.png 14
board 3 20 "BOARD SHOT (scene 3)" "npm run live: SIWE message on the board, PIN (camera away), USER, then BOOT = rejected"
clip panel-demo.mp4 "setpts=PTS/2"
clip scene5/5a-vault-check.mp4 null testnet.png
clip scene5/5b-flight-search.mp4 null testnet.png
clip scene5/5c-flight-book.mp4 null testnet.png
clip scene5/5d-flight-book.mp4 null testnet.png
clip scene6/6a-try-store.mp4
clip scene6/6b-monitor.mp4
clip scene6/6c-analytics.mp4
clip scene6/6d-gateway-report.mp4
card closing.png 16

ffmpeg -loglevel error -y -f concat -safe 0 -i "$TMP/list.txt" -c copy "$TMP/all.mp4"
# Voice-over from video/voiceover.py when it exists, otherwise a silent track.
if [ -f "$V/narration.wav" ]; then AUDIO=(-i "$V/narration.wav" -af apad); else AUDIO=(-f lavfi -i anullsrc=r=48000:cl=stereo); fi
SILENT=("${AUDIO[@]}" -map 0:v -map 1:a -shortest -c:a aac -b:a 160k -ar 48000 -movflags +faststart)
ffmpeg -loglevel error -y -i "$TMP/all.mp4" "${SILENT[@]}" -c:v copy "$V/egekey-demo-clean.mp4"
STYLE="FontName=DejaVu Sans,FontSize=9,PrimaryColour=&H00FFFFFF,BackColour=&H00000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=5,Alignment=2" # libass sizes are on a 288-line canvas: 9 ≈ 34 px at 1080p
ffmpeg -loglevel error -y -i "$TMP/all.mp4" "${SILENT[@]}" \
  -vf "scale=1728:972,pad=1920:1080:96:0:color=black,subtitles=$SRT:force_style='$STYLE'" \
  -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p "$V/egekey-demo-draft.mp4"
cp "$SRT" "$V/narration.srt"
for f in egekey-demo-draft.mp4 egekey-demo-clean.mp4; do
  echo "$V/$f $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$V/$f")s"
done
