# PianoBuddy – piano lessons on the iPad for a Yamaha PSR-E383

No cable needed: the iPad listens to the keyboard through its microphone.

## Put it on the iPad (once, about 5 minutes)
The microphone and offline mode only work from an https address, so the files go on GitHub Pages.
1. On github.com create a new **public** repository named `PianoBuddy`.
2. **Add file → Upload files**: drag in everything from this folder (the `tests` folder is not needed). Commit.
3. **Settings → Pages →** Deploy from a branch, `main`, `/ (root)` → Save.
4. On the iPad open `https://jayabalanvinothkumar.github.io/PianoBuddy/` in **Safari**.
5. Share → **Add to Home Screen** → Add. Open it from the home screen and allow the microphone.

## On the keyboard
Grand Piano voice, style / dual / split off, Transpose 0, **no headphones**, volume about half.
Then in the app: ⚙︎ → Microphone check → play middle C → it should show **C4**.

## Using it
- Tap the top-left name to switch between **Me** (starts on Easy) and **Child** (starts on Medium). Rename in ⚙︎.
- **Listen** (iPad plays), **Wait for me** (waits for the right note), **Play along** (keeps time and scores).
- **▶ at the start of a line** plays from that line. Tap any bar to move your place there.
- To repeat bars: tap **Loop**, then the first and last bar. Tap **Loop** again to stop.
- **Play / Pause / Resume** keeps your place. **Start over** goes to the first note, **Back / Next** move one note.
- **Songs** → type a name to search the built-in songs and free MIDI files on Wikimedia Commons. **★ Add** keeps it in your favourites (each player has their own list). Newer copyrighted songs are not there.
- **Add a song** also lets you type notes, or import MIDI / MusicXML.
- ⚙︎ → key, note letters, print / PDF, microphone sensitivity. If Print does nothing in the home-screen app, open the address in Safari.

## Limits
- One note at a time is recognised well. Chords are checked more leniently (one note of a three- or four-note chord may be missed).
- A noisy room or a TV can confuse listening.
- Songs and progress are stored only on this iPad.
- Finger numbers and the Easy / Medium / Hard left hand are generated suggestions.
- Sound from the iPad may be muted if silent mode is on.

## For changes
Bump `VERSION` in `sw.js` on every release. Tests: `node tests/run.mjs`.
Music symbols: Bravura font (see GLYPHS-LICENSE.txt).

## Tamil and Carnatic songs

Film songs are copyrighted and the free online catalogue has none, so type them yourself in Sa Ri Ga Ma: Songs, search "tamil", then **Type a song in Sa Ri Ga Ma**. Use `notation: swara`, `sa: C`, `raga: shankarabharanam`, then `S R G M P D N S'`. Numbers pick variants (R1 R2, G2 G3, M1 M2, D1 D2, N2 N3), `S'` is the higher Sa, `.S` the lower, `,` holds a note, `-` is a rest. Notes show as Sa Ri Ga Ma on the sheet and keyboard. Built in: Sarali Varisai 1, Mohanam, Shankarabharanam.

## Learn from YouTube

Songs, then **Learn from YouTube**: paste a link, the video plays inside the app, choose the part (From, To), and tap **Listen and write notes**. The iPad plays that part in a loop (1, 3 or 5 times) and listens with its microphone; the rounds are lined up and combined into one set of notes you can fix in the editor. Use the speaker, not headphones. If a video does not allow playing inside other apps, use **Listen to another device**. Tests: `node tests/run.mjs` and `node tests/transcribe.mjs`.
