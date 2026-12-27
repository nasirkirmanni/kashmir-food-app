#!/bin/sh
# Encodes the homepage's opening film for scroll scrubbing.
#
#   sh scripts/encode-hero-scrub.sh            (run from frontend/, needs ffmpeg with libx264)
#   sh scripts/encode-hero-scrub.sh --stills   (only the two pictures)
#
# The film is never played. components/hero/ScrollVideoHero.js seeks it to the frame that matches the
# scroll position, so what matters is how fast one arbitrary frame can be fetched and decoded:
#
#   keyint=24   A keyframe every second, at fixed places (no scene detection). To show a frame the
#               browser decodes from the keyframe before it, so this caps the work per seek at 24
#               frames. The master has a keyframe every two seconds at nine times the bit rate; with
#               hardware decoding off, Chrome took 77 ms a seek on it (13 frames a second) and takes
#               about 15 ms on this file. Keyframes are also where the bytes go, about half the file,
#               which is why they are not closer still.
#   bframes=0   Every frame depends only on frames before it, and frames sit in the file in the order
#               they are shown, so whatever has loaded so far can be shown in full. B-frames would
#               make the file about 8% smaller at the same quality (measured), at the price of
#               reordered frames and an edit list for browsers to interpret.
#   ref=4       Keeps the stream at level 3.1, which every hardware decoder takes.
#   crf 30      About 1.5 Mbit/s. The film runs under dark gradients and mostly in motion.
#   zones       The first two seconds are only ever seen through the hero's dark landing veil (62% black
#               at the top of the page, clear by 3.2 s), so they get fewer bits; the last two seconds
#               are the look the scroll comes to rest on, so they get more. Keep in step with
#               LANDING_DIM and dimOpacity in ScrollVideoHero.js. (Encoded when the veil was 82%; at
#               62% these frames still hold up beside the master.)
#   no audio    The element is muted and never plays.
#   faststart   The index sits at the front of the file, so the first bytes are enough to begin.
#
# It also takes two stills from the master, the frames the page shows as pictures: frame 0, the lid on,
# in the page from its first paint until the film is in (seen under the veil, hence the lower quality),
# and frame 220, the lid off, for visitors who ask for reduced motion and for when the film fails.
#
# The page loads the results under names with a version in them and tells browsers to keep them for a
# year (next.config.js). Changing one therefore means a new name: raise the version here, in
# ScrollVideoHero.js and in next.config.js together.
set -eu

# The master is this script's input and nothing else. It is kept outside public/ so that the site
# does not serve it: no page loads it, and it is eight times the size of the film made from it.
MASTER="media-masters/hero.mp4"            # 1280x720, 24 frames a second, 240 frames
OUT="public/redesign/hero-scrub-v2.mp4"
STILL_CLOSED="public/redesign/hero-still-closed-v1.webp"
STILL_OPEN="public/redesign/hero-still-open-v1.webp"

still() { # frame, quality, file
  ffmpeg -hide_banner -loglevel error -i "$MASTER" -vf "select=eq(n\\,$1)" -frames:v 1 -f image2pipe -c:v png - |
    node -e 'require("sharp")(require("fs").readFileSync(0)).webp({ quality: +process.argv[1], effort: 6 }).toFile(process.argv[2]).then((i) => console.log(process.argv[2], i.width + "x" + i.height, i.size, "bytes"))' "$2" "$3"
}
still 0 30 "$STILL_CLOSED"
still 220 50 "$STILL_OPEN"
[ "${1:-}" = "--stills" ] && exit 0 # just the pictures

ffmpeg -hide_banner -loglevel error -y -i "$MASTER" \
  -map 0:v:0 -an -map_metadata -1 \
  -c:v libx264 -preset veryslow -profile:v high -level:v 3.1 -pix_fmt yuv420p \
  -crf 30 \
  -x264-params "keyint=24:min-keyint=24:scenecut=0:bframes=0:ref=4:zones=0,23,b=0.6/24,47,b=0.75/192,239,b=1.3" \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart \
  "$OUT"

ffprobe -v error -select_streams v:0 -count_frames \
  -show_entries stream=codec_name,profile,level,width,height,r_frame_rate,nb_read_frames:format=duration,size \
  -of default=noprint_wrappers=1 "$OUT"
