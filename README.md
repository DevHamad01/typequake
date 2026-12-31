# TYPEQUAKE

3D word-smash typing game. Type the giant word; every correct key launches its key cap into the letter, finished words shatter, and the room darkens as your combo grows.

## Run

```
npm install
npm run dev        # http://localhost:5181
npm run build      # static build in dist/ (open with any static server)
```

## Controls

| Where | Key | Action |
|---|---|---|
| Title | any key / tap | start |
| Menus | arrows / Tab, Enter, Esc | move, open, back |
| Levels | arrows, Enter | choose, play |
| Levels | Page Up / Page Down (or Q / E) | previous / next chapter |
| Game | A–Z | type |
| Game | Esc | pause (Enter = restart, or end an endless run; Backspace = quit) |
| Results | Enter / Space / Tab / Backspace | next / retry / drill missed keys / back |

On touch screens, tap the 3D keyboard keys directly. Outside a run (results screen, for example) clicking the 3D keyboard only plays its sound. The button next to the sound icon toggles fullscreen.

## Levels

60 levels in 6 chapters (FOOTHILLS, FAULTLINE, RIFT, MAGMA, EPICENTER, CORE), generated in `src/levels.ts`:

- Words get longer and levels get longer as you go.
- Chapter 1 pulses the next key on the keyboard as a hint.
- From the chapter 1 boss on, levels are **TIMED**: the word sinks into the floor. If it disappears before you break it, you lose one of 3 lives. Losing all 3 ends the run (BURIED screen).
- Level 5 of each chapter is a **SENTENCE** level (words in order); level 10 is a **BOSS** with long words and a tighter timer.
- Every level has its own WPM targets for 2 and 3 stars (3 stars also needs 96% accuracy).

## Modes

- **Challenges**: 20 fixed goals, N words in N seconds. Some limit mistakes. Stars depend on the time left (12% = 2, 25% = 3).
- **Endless**: no clock, word limit or lives. Four word packs: Classic, Roman Urdu, Code, Numbers (adds a number row).
- **Daily**: 30 words generated from the date, the same for everyone, with a day streak.
- **Weak keys**: 25 words built from the keys you miss most.
- **Your text**: paste any text (letters A–Z, up to 300 words).
- **Ghost race**: levels and challenges show your fastest earlier run as a marker on the progress bar.

Profile, stats, badges, settings and records are stored in this browser only (localStorage). There is no server, so nothing syncs between devices.

## Files

- `src/modes.ts`: challenges, word packs, daily, drill and custom-text runs
- `src/store.ts`: settings, profile and records
- `src/badges.ts`: badge list and unlock rules
- `src/panels.ts`: menu, challenges, endless, profile, settings and help screens

- `src/config.ts`: name, palette, callouts, combo tiers
- `src/levels.ts`: word bank, sentences, level/chapter generator
- `src/game.ts`: rules: scoring, combo, milestones, results, saved progress (localStorage)
- `src/scene.ts`: renderer, camera, lights, room darkening, bloom, camera shake
- `src/keyboard3d.ts`: 3D keyboard (press, glow, miss flash, tap picking)
- `src/word3d.ts`: extruded 3D word (drop-in, hit, wobble)
- `src/fx.ts`: shards, smoke, floor rings, flying key caps, confetti
- `src/hud.ts` + `src/style.css`: HUD, popups, callouts, flash, title/levels/results screens
- `src/audio.ts`: synthesized sound effects and the 7 keyboard sound packs
- `scripts/make-font.mjs`: regenerates the 3D font JSON from the Archivo Black font
