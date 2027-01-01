//--------------------------------------------------------------------------------------------------
// File		: player.js
// Desc		: PSG を鳴らす。コアはエミュレータと同じもので、ここはレジスタに書く側
//--------------------------------------------------------------------------------------------------
'use strict';

const PSG_CLOCK = 7159090;
const PSG_RATE = 44100;
const PSG_GAIN = 2 / 32768;		// エミュレータのミキサーと同じ倍率。はみ出したら切るのも同じ

//--------------------------------------------------------------------------------------------------
// PSG.Player
// Desc		: 演奏する人。音を出す先（AudioContext）とは分けてある
// Param	: コアの関数（psg_write など）と memory
// Return	: なし
//--------------------------------------------------------------------------------------------------
PSG.Player = class {
	constructor(core) {
		this.core = core;
		this.tracks = [];
		this.playing = false;
		this.step = 0;
		this.mutes = [false, false, false, false, false, false];
		this.left = new Float32Array(0);
		this.right = new Float32Array(0);
		this.rest = 0;
		this.reset();
	}

	//--------------------------------------------------------------------------------------------------
	// reset
	// Desc		: 全チャンネルを止めて、演奏の前の状態にする
	// Param	: なし
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	reset() {
		this.tempo = 120;
		this.channels = [];
		this.core.psg_write(9, 0);
		this.core.psg_write(1, 0xcc);
		for (let i = 0; i < PSG.NUM_TRACKS; i++) {
			this.channels.push({ tone: 0, loaded: -1, volume: 31, note: null, live: null, now: null });
			this.write(i, 4, 0);
			this.write(i, 5, 0xff);
			this.write(i, 7, 0);
		}
	}

	//--------------------------------------------------------------------------------------------------
	// write
	// Desc		: チャンネルを選んで、レジスタに書く
	// Param	: チャンネル
	//			: レジスタ番号
	//			: 値
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	write(no, reg, value) {
		this.core.psg_write(0, no);
		this.core.psg_write(reg, value);
	}

	//--------------------------------------------------------------------------------------------------
	// load
	// Desc		: 音色をチャンネルに入れる。波形は、音を止めて D/A を一度通し、先頭から32個書く
	// Param	: チャンネル
	//			: 音色番号
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	load(no, tone) {
		const ch = this.channels[no];
		if (ch.loaded === tone) {
			return;
		}
		ch.loaded = tone;
		this.write(no, 4, 0x40);
		this.write(no, 4, 0);
		if (tone !== PSG.NOISE) {
			this.write(no, 7, 0);
			PSG.tones[tone].wave.forEach((v) => this.write(no, 6, v));
		}
	}

	//--------------------------------------------------------------------------------------------------
	// sound
	// Desc		: 音を出す。ノイズは、音の高さをノイズの細かさに読み替える
	// Param	: チャンネル
	//			: 音色番号
	//			: 音の高さ（A4=69）
	//			: 音量（0-31）
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	sound(no, tone, note, volume) {
		this.load(no, tone);
		if (tone === PSG.NOISE) {
			this.write(no, 7, PSG.noise(note));
		}
		else {
			const freq = PSG.frequency(note);
			this.write(no, 2, freq & 0xff);
			this.write(no, 3, freq >> 8);
		}
		this.write(no, 4, 0x80 | volume);
	}

	//--------------------------------------------------------------------------------------------------
	// play
	// Desc		: 曲を鳴らす
	// Param	: 読んだトラック6つ
	//			: 始める位置
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	play(tracks, from) {
		const lives = this.channels.map((ch) => ch.live);
		this.reset();
		this.tracks = tracks.map((t) => ({ events: t.events, steps: t.steps, loop: t.loop, next: 0, base: 0, done: false }));
		this.channels.forEach((ch, i) => { ch.live = lives[i]; });
		for (this.step = 0; this.step < from; this.step++) {
			this.dispatch();
		}
		this.playing = true;
	}

	//--------------------------------------------------------------------------------------------------
	// stop
	// Desc		: 曲を止める
	// Param	: なし
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	stop() {
		this.playing = false;
		this.channels.forEach((ch, i) => {
			ch.now = null;
			if (ch.live === null) {
				this.write(i, 4, 0);
			}
		});
	}

	//--------------------------------------------------------------------------------------------------
	// dispatch
	// Desc		: 今の位置に来たことを、全トラック分やる
	// Param	: なし
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	dispatch() {
		this.tracks.forEach((t, no) => {
			while (!t.done) {
				if (t.next === t.events.length) {
					if (this.step < t.base + t.steps) {
						return;
					}
					if (!t.loop) {
						t.done = true;
						return;
					}
					t.base += t.steps;
					t.next = 0;
					continue;
				}
				const e = t.events[t.next];
				if (t.base + e.step > this.step) {
					return;
				}
				t.next++;
				this.act(no, e);
			}
		});
	}

	//--------------------------------------------------------------------------------------------------
	// act
	// Desc		: 1つのことをやる。鍵盤で弾いているチャンネルは、弾いている方を優先する
	// Param	: チャンネル
	//			: すること
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	act(no, e) {
		const ch = this.channels[no];
		const free = (ch.live === null);
		switch (e.type) {
		case 'tempo':	this.tempo = e.value; break;
		case 'main':	this.core.psg_write(1, e.value * 0x11); break;
		case 'volume':	ch.volume = e.value; break;
		case 'tone':	ch.tone = e.value; break;
		case 'reg':		this.write(no, e.value[0], e.value[1]); break;
		case 'on':
			ch.now = e;
			if (free && !this.mutes[no]) {
				this.sound(no, ch.tone, e.value, ch.volume);
			}
			break;
		case 'off':
			ch.now = null;
			if (free) {
				this.write(no, 4, 0);
			}
			break;
		}
	}

	//--------------------------------------------------------------------------------------------------
	// press
	// Desc		: 鍵盤を押した
	// Param	: チャンネル
	//			: 音色番号
	//			: 音の高さ
	//			: 音量（0-31）
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	press(no, tone, note, volume) {
		this.channels[no].live = note;
		this.sound(no, tone, note, volume);
	}

	//--------------------------------------------------------------------------------------------------
	// release
	// Desc		: 鍵盤を離した
	// Param	: チャンネル
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	release(no) {
		if (this.channels[no].live !== null) {
			this.channels[no].live = null;
			this.write(no, 4, 0);
		}
	}

	//--------------------------------------------------------------------------------------------------
	// refresh
	// Desc		: 波形が変わったので、入れ直す
	// Param	: 音色番号
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	refresh(tone) {
		this.channels.forEach((ch) => {
			if (ch.loaded === tone) {
				ch.loaded = -1;
			}
		});
	}

	//--------------------------------------------------------------------------------------------------
	// render
	// Desc		: 音を作る
	// Param	: 左のバッファ
	//			: 右のバッファ
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	render(left, right) {
		let done = 0;
		while (done < left.length) {
			if (this.left.length === 0) {
				this.advance();
			}
			const n = Math.min(left.length - done, this.left.length);
			left.set(this.left.subarray(0, n), done);
			right.set(this.right.subarray(0, n), done);
			this.left = this.left.subarray(n);
			this.right = this.right.subarray(n);
			done += n;
		}
	}

	//--------------------------------------------------------------------------------------------------
	// advance
	// Desc		: 演奏を1つ進めて、その分の音を作っておく
	// Param	: なし
	// Return	: なし
	//--------------------------------------------------------------------------------------------------
	advance() {
		let clocks = PSG_CLOCK / 200;
		if (this.playing) {
			this.dispatch();
			this.step++;
			clocks = PSG_CLOCK * 60 / (this.tempo * PSG.QUARTER);
			if (this.tracks.every((t) => t.done)) {
				this.stop();
			}
		}
		this.rest += clocks;
		const whole = Math.floor(this.rest);
		this.rest -= whole;

		const count = this.core.psg_clock(whole);
		const frames = new Int32Array(this.core.memory.buffer, this.core.psg_frames(), count * 2);
		this.left = new Float32Array(count);
		this.right = new Float32Array(count);
		for (let i = 0; i < count; i++) {
			this.left[i] = Math.max(-1, Math.min(1, frames[i * 2] * PSG_GAIN));
			this.right[i] = Math.max(-1, Math.min(1, frames[i * 2 + 1] * PSG_GAIN));
		}
	}
};

//--------------------------------------------------------------------------------------------------
// PSG.frequency
// Desc		: 音の高さから、周波数レジスタの値を求める
// Param	: 音の高さ（A4=69、440Hz）
// Return	: レジスタの値
//--------------------------------------------------------------------------------------------------
PSG.frequency = function (note) {
	return Math.min(0xfff, Math.round(PSG_CLOCK / 2 / (32 * 440 * Math.pow(2, (note - 69) / 12))));
};

//--------------------------------------------------------------------------------------------------
// PSG.noise
// Desc		: 音の高さを、ノイズの細かさに読み替える
// Param	: 音の高さ
// Return	: ノイズのレジスタの値
//--------------------------------------------------------------------------------------------------
PSG.noise = function (note) {
	return 0x80 | Math.max(1, Math.min(31, note - 44));
};

//--------------------------------------------------------------------------------------------------
// PSG.openCore
// Desc		: 埋めてある PSG コアを動かす
// Param	: なし
// Return	: コアの関数と memory（Promise）
//--------------------------------------------------------------------------------------------------
PSG.openCore = async function () {
	const bytes = Uint8Array.from(atob(PSG.CORE), (c) => c.charCodeAt(0));
	const made = await WebAssembly.instantiate(bytes, { env: { pow: Math.pow } });
	made.instance.exports.__wasm_call_ctors();
	made.instance.exports.psg_open();
	return made.instance.exports;
};
