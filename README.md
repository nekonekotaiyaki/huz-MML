# MML

A small **PSG music editor** for the Huz Project. Write music for the six PSG channels of the HuC6230 as MML (music written as text), and hear it right away.

Japanese: [README_jp.md](README_jp.md)

> **This is a prototype.** The screen and the file format may still change.

On this machine, the PSG shares the sound hardware with CD audio: it is one or the other. CD audio cannot be used while a movie is streaming either, so the PSG is a useful source of music next to ADPCM.

## Features
- **MML:** six tracks. The note being played is highlighted, and the music can be edited while it plays
- **Keyboard:** play with the mouse or the PC keyboard. Notes played with the mouse are also written into the track
- **Tones:** a tone is a waveform of 32 points with 32 levels. Square (50%, 25%, 12.5%), triangle, sawtooth, sine, noise and organ are built in, and eight more can be drawn with the mouse
- **Overview:** all tracks are shown as a picture. Click it to play from there

The sound is made by **the PSG core of [huz-c62emu](https://github.com/nekonekotaiyaki/huz-c62emu) itself**, compiled to WebAssembly without changes, so it sounds the same as the emulator.

Exporting data for games, and the driver to play it, are not ready yet.

The user interface is in Japanese. See [README_jp.md](README_jp.md) for how to write MML.

## Running
Open `src/app/index.html` in a browser. Nothing needs to be installed.

With Node.js, `npm run html` makes a single file, `dist/MML.html`.

To rebuild the PSG core (`src/app/js/core.js`), place `huz-c62emu` next to this repository and run `npm run core`. It needs clang and lld.

## License
Copyright (C) 2027 Huz Project

GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE](LICENSE) for the full text.

`src/app/js/core.js` is compiled from the PSG core of huz-c62emu, which is under the same license.
