//--------------------------------------------------------------------------------------------------
// File		: encode.js
// Desc		: ゲーム用のデータ（.psg）に書く。読むのは、huz-c62sdk の samples/psg
//--------------------------------------------------------------------------------------------------
'use strict';

PSG.encode = (function () {

// ファイルの種類。huz-c62tool の c62img.h と番号を分け合う（27-31 は huz-ace）
const TYPE = 26;
const HEAD = 16;
const TIMER_CLOCK = 1431818;		// タイマーの1秒あたりの数
const TIMER_MAX = 65535;
const NOISE = 0xff;					// 音色番号の代わりに書く、ノイズの印

// 命令。0x01-0x7f は、その数だけ待つ
const OP = { WAIT: 0x80, ON: 0x90, OFF: 0xa0, NOISE: 0xa1, TONE: 0xb0, VOLUME: 0xc0, REG: 0xd0, PERIOD: 0xe0, LOOP: 0xf0, END: 0xff };

//--------------------------------------------------------------------------------------------------
// gcd
// Desc		: 最大公約数
// Param	: 数
//			: 数
// Return	: 最大公約数
//--------------------------------------------------------------------------------------------------
function gcd(a, b) {
	return b ? gcd(b, a % b) : a;
}

//--------------------------------------------------------------------------------------------------
// period
// Desc		: 割り込みの間隔を、タイマーの値で求める
// Param	: テンポ
//			: 1回の割り込みで進む細かさ
// Return	: タイマーの値
//--------------------------------------------------------------------------------------------------
function period(tempo, unit) {
	return Math.round(TIMER_CLOCK * 60 * unit / (tempo * PSG.QUARTER));
}

//--------------------------------------------------------------------------------------------------
// findUnit
// Desc		: 1回の割り込みで、どれだけ進めればよいかを決める。割り込みは少ないほど軽いので、全部の時刻を割り切れる、一番大きい数にする
// Param	: 読んだトラック6つ
//			: 使うテンポの並び
// Return	: 細かさ
//--------------------------------------------------------------------------------------------------
function findUnit(tracks, tempos) {
	let unit = 0;
	for (const t of tracks) {
		t.events.forEach((e) => { unit = gcd(unit, e.step); });
		unit = gcd(unit, t.steps);
	}
	unit = unit || PSG.QUARTER;
	// タイマーは約 45 ミリ秒までしか数えられないので、遅い曲では、もう少し細かくする
	const slow = Math.min(...tempos);
	for (let n = unit; n > 1; n--) {
		if (unit % n === 0 && period(slow, n) <= TIMER_MAX) {
			return n;
		}
	}
	return 1;
}

//--------------------------------------------------------------------------------------------------
// encodeTrack
// Desc		: 1トラック分を、命令の並びにする
// Param	: 読んだトラック
//			: 細かさ
//			: 音色番号 → ファイルの中の番号
// Return	: バイトの並び
//--------------------------------------------------------------------------------------------------
function encodeTrack(track, unit, tones) {
	const out = [];
	let now = 0;
	let tone = -1;
	const wait = (step) => {
		let n = (step - now) / unit;
		now = step;
		while (n > 0x7f) {
			const part = Math.min(n, 0xffff);
			out.push(OP.WAIT, part & 0xff, part >> 8);
			n -= part;
		}
		if (n > 0) {
			out.push(n);
		}
	};
	for (const e of track.events) {
		// 音色が同じなら、書かない。ただし、最初の1つは、くり返しで戻ったときのために書いておく
		if (e.type === 'tone' && e.value === tone) {
			continue;
		}
		wait(e.step);
		switch (e.type) {
		case 'on':
			if (tone === PSG.NOISE) {
				out.push(OP.NOISE, PSG.noise(e.value));
			}
			else {
				const freq = PSG.frequency(e.value);
				out.push(OP.ON | (freq >> 8), freq & 0xff);
			}
			break;
		case 'off':
			out.push(OP.OFF);
			break;
		case 'tone':
			tone = e.value;
			out.push(OP.TONE, (tone === PSG.NOISE) ? NOISE : tones.indexOf(tone));
			break;
		case 'volume':
			out.push(OP.VOLUME, e.value);
			break;
		case 'main':
			out.push(OP.REG, 1, e.value * 0x11);
			break;
		case 'reg':
			out.push(OP.REG, e.value[0], e.value[1]);
			break;
		case 'tempo': {
			const count = period(e.value, unit);
			out.push(OP.PERIOD, count & 0xff, count >> 8);
			break;
		}
		}
	}
	wait(track.steps);
	out.push(track.loop ? OP.LOOP : OP.END);
	return out;
}

//--------------------------------------------------------------------------------------------------
// encode
// Desc		: 曲を .psg にする
// Param	: 読んだトラック6つ
// Return	: { bytes: ファイルの中身、rate: 1秒あたりの割り込みの回数（最初のテンポで） }。大きすぎれば null
//--------------------------------------------------------------------------------------------------
function encode(tracks) {
	const events = tracks.flatMap((t) => t.events);
	const tempos = events.filter((e) => e.type === 'tempo').map((e) => e.value);
	const begin = events.find((e) => e.type === 'tempo' && e.step === 0);
	const start = begin ? begin.value : 120;
	const unit = findUnit(tracks, [start, ...tempos]);
	const tones = [...new Set(events.filter((e) => e.type === 'tone' && e.value !== PSG.NOISE).map((e) => e.value))].sort((a, b) => a - b);
	const first = period(start, unit);
	// 音の入っているトラックの印。効果音では、このトラックだけを、曲から借りる
	const used = tracks.reduce((bits, t, i) => bits | (t.events.some((e) => e.type === 'on') ? 1 << i : 0), 0);

	const body = [];
	const offsets = [];
	const wavesAt = tracks.length * 2;
	let at = wavesAt + tones.length * 32;
	const streams = tracks.map((t) => {
		const data = encodeTrack(t, unit, tones);
		offsets.push(at);
		at += data.length;
		return data;
	});
	const size = at + (at & 1);
	if (size > 0xffff) {
		return null;
	}
	offsets.forEach((n) => body.push(n & 0xff, n >> 8));
	tones.forEach((no) => body.push(...PSG.tones[no].wave));
	streams.forEach((data) => data.forEach((n) => body.push(n)));

	const bytes = new Uint8Array(HEAD + size);
	bytes.set([TYPE, 0, size & 0xff, size >> 8, tracks.length, 0, tones.length, 0, first & 0xff, first >> 8, used]);
	bytes.set(body, HEAD);
	return { bytes, rate: TIMER_CLOCK / first };
}

return encode;

})();
