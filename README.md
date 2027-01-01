# MML

A small **PSG music editor** for the Huz Project. Write music for the six PSG channels of the HuC6230 on a piano roll or as MML (music written as text), and hear it right away.

Japanese: [README_jp.md](README_jp.md)

> **This is a prototype.** The screen and the file format may still change.

On this machine, the PSG shares the sound hardware with CD audio: it is one or the other. CD audio cannot be used while a movie is streaming either, so the PSG is a useful source of music next to ADPCM.

## Features
- **Piano roll (F5):** place notes as bars on a grid of pitch and time. No knowledge of MML is needed
- **MML (F6):** write music as text. The note being played is highlighted, and the text can be edited while it plays. The keyboard below is only for trying out sounds
- There are six tracks, and **each one is either a piano roll or MML**. A track can be converted later; comments and other things a roll cannot hold are lost when converting to a roll
- **Tones:** a tone is a waveform of 32 points with 32 levels. Square (50%, 25%, 12.5%), triangle, sawtooth, sine, noise and organ are built in, and eight more can be drawn with the mouse
- **Overview:** all tracks are shown as a picture. Click it to play from there

The sound is made by **the PSG core of [huz-c62emu](https://github.com/nekonekotaiyaki/huz-c62emu) itself**, compiled to WebAssembly without changes, so it sounds the same as the emulator.

It also writes compact data for games (`.psg`). An example driver that plays it is in `samples/psg/` of [huz-c62sdk](https://github.com/nekonekotaiyaki/huz-c62sdk). The format is described in [README_jp.md](README_jp.md).

The user interface is in Japanese. See [README_jp.md](README_jp.md) for how to write MML.

## Running
Open `src/app/index.html` in a browser. Nothing needs to be installed.

With Node.js, `npm run html` makes a single file, `dist/MML.html`.

To rebuild the PSG core (`src/app/js/core.js`), place `huz-c62emu` next to this repository and run `npm run core`. It needs clang and lld.

## License
Copyright (C) 2027 Huz Project

GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE](LICENSE) for the full text.

`src/app/js/core.js` is compiled from the PSG core of huz-c62emu, which is under the same license.
