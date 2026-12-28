# Making a reel by hand

The standard for every reel (emotion, hook, shape, ending, how we judge it) is the 'Reels' tab of the rulebook. Read it first.

Until the desk makes videos itself, a chat makes them like this.

1. Read the brief and script with `desk_reel` (story number).
   **Voice first.** If `own_voice` is "not decided", ask Anshul or Divya whether they want to use their own voice, and wait. If yes, give them the `say` lines and wait for the recording before any picture is drawn. Never an AI voice.
   With a recording: clean it (cut long pauses, less boom, even loudness), find the time of every spoken word, and set each scene and each new point to those times. Keep the music well under the voice, and check that every line in the script was recorded. Without one: words, movement, music and a few sounds that match the picture carry the reel.
2. Copy the nearest design here to `reel.html` in a new folder. `render(t)` draws the frame for second `t`. Scene lengths follow the voice when there is one, and are counted in beats of the music when there is not.
3. Put beside it: the fonts and logo from `../src/artAssets.js` (serif, sans, sansBold as .woff2; markLight, speck as .png) and the story's own pictures, from the R2 bucket `wocult-desk-art` or the live story.
4. Music: Scott Buckley tracks from Wocult Radio (project doc `claude/radio-music-tracks.md`). `beat.py` finds the tempo and the first beat. Set `BT` to 60 divided by the tempo, and end the video where the music settles.
5. Check stills first: `node film.mjs stills 1,5,10`. Then `node film.mjs` films it (1080 x 1920, 30 frames a second). Add the music with ffmpeg at -14 LUFS.
6. Every scene carries the approved W with the round dot (logo 48) at the top right: white on a black disc, or black on a white disc on black scenes. The last scene has the W beside the WOCULT wordmark. Keep words between 200 and 1,600 pixels from the top, clear of Instagram's own buttons. Say what the reel is about in the first three seconds. Put a source line on every scene with a figure.
7. The caption ends with the music credit, for example: Music: 'Home Was You' by Scott Buckley, released under CC-BY 4.0. www.scottbuckley.com.au
