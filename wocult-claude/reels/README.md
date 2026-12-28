# Making a reel

The standard for every reel (emotion, hook, shape, ending, how we judge it) is the 'Reels' tab of the rulebook. Read it first.

Since 28 December 2026 an editor's "Go ahead, make the reel" button starts this. `desk_queue` then gives the approved script and an upload command. A chat can make one the same way from `desk_reel`.

Quick start: `bash start.sh /tmp/reel` puts the fonts, logos and scripts in a folder, and installs Chrome and ffmpeg if they are missing. Then work in that folder.

1. Read the approved script. Keep its words, order and scene lengths.
   **Voice.** The button means no voice: music and a few sounds. If an editor chose to record, no video is made before the recording is there. Never an AI voice. With a recording: clean it (cut long pauses, less boom, even loudness), find the time of every spoken word, and set each scene and each new point to those times. Keep the music well under the voice, and check that every line was recorded.
2. Copy the nearest design here to `reel.html` in a new folder. `render(t)` draws the frame for second `t`. Scene lengths follow the voice when there is one, and are counted in beats of the music when there is not.
3. Put beside it: the fonts and logo from `../src/artAssets.js` (serif, sans, sansBold as .woff2; markLight, speck as .png) and the story's own pictures, from the R2 bucket `wocult-desk-art` or the live story.
   `steps-unpaid-salary.html` (28 December 2026) is the best start for a reel of steps or rights: nine short scenes, a calendar that loops, a form, signboards, a checklist. `number-price-of-coming-home.html` suits one big number, `event-pune-work-songs.html` an event.
4. Music: Scott Buckley tracks from Wocult Radio, listed below. `beat.py` finds the tempo and the first beat. Set `BT` to 60 divided by the tempo, and end the video where the music settles.
5. Check stills first: `node film.mjs stills 1,5,10`. Then `node film.mjs` films it (1080 x 1920, 30 frames a second). Make the few sounds as `sfx-unpaid-salary.py` does (it writes `sfx.wav`), then `bash mix.sh track.mp3 <start second>` puts music and sounds under the film at -14 LUFS and writes `reel.mp4`. Take stills of the finished file and look at them.
6. Every scene carries the approved W with the round dot (logo 48) at the top right: white on a black disc, or black on a white disc on black scenes. The last scene has the W beside the WOCULT wordmark. Keep words between 200 and 1,600 pixels from the top, clear of Instagram's own buttons. Say what the reel is about in the first three seconds. Put a source line on every scene with a figure.
7. The caption ends with the music credit, for example: Music: 'Home Was You' by Scott Buckley, released under CC-BY 4.0. www.scottbuckley.com.au
8. Send it with the upload command. Give the credit line in the header: `X-Music-Credit: Music: 'Cobalt' by Scott Buckley, released under CC-BY 4.0. www.scottbuckley.com.au`. The desk adds it to the caption. Use plain straight quotes and no other special characters.

## Look for these before filming
Text that touches or covers other text, a sheet or a sign that hides words, a word cut at the edge, anything see-through that should be solid, a point on screen too short to read, and a last frame that does not run into the first.

## Music
Addresses start with `https://cdn.prod.website-files.com/6953cd76905788ee99a03a6c/`.

| Mood | Track | File |
|---|---|---|
| Serious | Cobalt (from 9.5 seconds; no strong beat, so the script's own timings work) | `6b2f7640a7b1897cc43a1440_scott-buckley-cobalt.mp3` |
| Serious | Solace | `6b2f764752695482a8045e9a_scott-buckley-solace.mp3` |
| Calm | Home Was You | `6b2f7645fe2458d2512362e1_scott-buckley-home-was-you.mp3` |
| Calm | Life Is | `6b2f7645b682683ded5c84d4_scott-buckley-life-is.mp3` |
| Hopeful | Skyward | `6b2f76452aeacb53f8ef850e_scott-buckley-skyward.mp3` |
| Hopeful | Castles in the Sky | `6b2f76428ed3f691396a463a_scott-buckley-castles-in-the-sky.mp3` |
| Lively | With These Hands | `6b2f7645ec01a5947618456f_scott-buckley-with-these-hands.mp3` |
| Lively | Origami | `6b2f7640ed7d06a7b3c31f48_scott-buckley-origami.mp3` |
