//--------------------------------------------------------------------------------------------------
// File		: mml.js
// Desc		: MML（文字の楽譜）を読んで、いつ何をするかの並びにする。書き方は GMAKER PLUS の MMC に合わせる
//--------------------------------------------------------------------------------------------------
'use strict';

PSG.QUARTER = 192;			// 四分音符の細かさ
PSG.NUM_TRACKS = 6;
PSG.MAX_BARS = 400;

//--------------------------------------------------------------------------------------------------
// PSG.parseMml
// Desc		: 1トラック分の MML を読む。間違いがあっても、読めるところは最後まで読む
// Param	: 文字列
//			: トラック番号（0-5）
// Return	: events（時刻順）、steps（長さ）、loop、errors、読み終わりの octave と length
//--------------------------------------------------------------------------------------------------
PSG.parseMml = function (text, track) {
	const semitones = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
	const events = [];
	const errors = [];
	let pos = 0;
	let time = 0;
	let octave = 4;
	let length = 4;
	let quant = 8;
	let tone = -1;
	let volume = 31;
	let loop = false;

	const fail = (from, message) => errors.push({ pos: from, end: Math.max(pos, from + 1), message });
	const add = (at, type, value, from) => events.push({ step: Math.round(at), type, value, pos: from, end: pos });
	const blank = () => {
		while (text[pos] === ' ' || text[pos] === '\t') {
			pos++;
		}
	};
	const number = () => {
		blank();
		const from = pos;
		while (text[pos] >= '0' && text[pos] <= '9') {
			pos++;
		}
		return (pos > from) ? parseInt(text.slice(from, pos), 10) : null;
	};
	// 範囲の決まった数を読む。外れていたら、間違いとして残して null を返す
	const ranged = (from, name, min, max) => {
		const n = number();
		if (n === null || n < min || n > max) {
			fail(from, name + 'は ' + min + '～' + max + ' です');
			return null;
		}
		return n;
	};
	// 音長と符点。省いたときは L の長さ
	const duration = (from) => {
		let n = number();
		if (n === null) {
			n = length;
		}
		else if (n < 1 || n > 256) {
			fail(from, '音の長さは 1～256 です');
			n = length;
		}
		let steps = PSG.QUARTER * 4 / n;
		let half = steps / 2;
		while (text[pos] === '.') {
			steps += half;
			half /= 2;
			pos++;
		}
		return steps;
	};

	while (pos < text.length) {
		const from = pos;
		const head = (from === 0) || (text[from - 1] === '\n');
		const raw = text[pos++];
		const c = raw.toLowerCase();

		if (/\s/.test(c)) {
			continue;
		}
		if (c === ';' || (head && (c === '/' || c === '#'))) {
			while (pos < text.length && text[pos] !== '\n') {
				pos++;
			}
			continue;
		}
		if (loop) {
			fail(from, 'Z（先頭に戻る）のあとは、鳴りません');
			break;
		}
		if (c in semitones) {
			let note = 12 + octave * 12 + semitones[c];
			while (text[pos] === '#' || text[pos] === '+' || text[pos] === '-') {
				note += (text[pos] === '-') ? -1 : 1;
				pos++;
			}
			let steps = duration(from);
			while (text[pos] === '&') {
				const tie = text.slice(pos).match(/^&\s*([a-gA-G])([+#-]*)/);
				const shift = tie ? [...tie[2]].reduce((n, x) => n + ((x === '-') ? -1 : 1), 0) : 0;
				if (!tie || 12 + octave * 12 + semitones[tie[1].toLowerCase()] + shift !== note) {
					pos++;
					fail(pos - 1, '& のあとには、同じ高さの音を書きます');
					break;
				}
				pos += tie[0].length;
				steps += duration(from);
			}
			if (tone === -1) {
				tone = 0;
				add(time, 'tone', 0, from);
			}
			add(time, 'on', note, from);
			Object.assign(events[events.length - 1], { len: Math.round(time + steps) - Math.round(time), quant, tone, volume });
			add(time + steps * quant / 8, 'off', note, from);
			time += steps;
			continue;
		}
		let n = null;
		switch (c) {
		case 'r':
			time += duration(from);
			break;
		case 'o':
			n = ranged(from, 'オクターブ', 1, 8);
			octave = (n === null) ? octave : n;
			break;
		case '<':
		case '>':
			n = octave + ((c === '>') ? 1 : -1);
			if (n < 1 || n > 8) {
				fail(from, 'オクターブが 1～8 を出ました');
				break;
			}
			octave = n;
			break;
		case 'l':
			n = ranged(from, '音の長さ', 1, 256);
			length = (n === null) ? length : n;
			break;
		case 'q':
			n = ranged(from, 'Q（音を切る割合）', 1, 8);
			quant = (n === null) ? quant : n;
			break;
		case 't':
			n = ranged(from, 'テンポ', 30, 300);
			if (n !== null) {
				add(time, 'tempo', n, from);
			}
			break;
		case 'v':
			if (raw === 'V') {
				n = ranged(from, '大きい V（全体の音量）', 0, 15);
			}
			else {
				n = ranged(from, '小さい v（このトラックの音量）', 0, 31);
			}
			if (n !== null) {
				add(time, (raw === 'V') ? 'main' : 'volume', n, from);
				volume = (raw === 'V') ? volume : n;
			}
			break;
		case '@':
			n = ranged(from, '音色', 0, PSG.NUM_TONES - 1);
			if (n === PSG.NOISE && track < 4) {
				fail(from, 'ノイズは、トラック 4 と 5 だけで鳴ります');
				break;
			}
			if (n !== null) {
				tone = n;
				add(time, 'tone', n, from);
			}
			break;
		case 'y': {
			const no = ranged(from, 'レジスタ番号', 0, 9);
			blank();
			if (no === null) {
				break;
			}
			if (text[pos] !== ',') {
				fail(from, 'Y は「Y番号,値」と書きます');
				break;
			}
			pos++;
			n = ranged(from, 'レジスタの値', 0, 255);
			if (n !== null) {
				add(time, 'reg', [no, n], from);
			}
			break;
		}
		case 'z':
			if (time === 0) {
				fail(from, 'Z の前に、音がありません');
				break;
			}
			loop = true;
			break;
		default:
			fail(from, '「' + raw + '」は読めません');
			break;
		}
	}

	// 同じ時刻なら、前の音を止めてから次を始める。ほかは書いた順のまま
	events.forEach((e, i) => { e.order = i; });
	const rank = (e) => (e.type === 'off') ? 0 : 1;
	events.sort((a, b) => a.step - b.step || rank(a) - rank(b) || a.order - b.order);
	return { events, steps: Math.round(time), loop, errors, octave, length };
};

//--------------------------------------------------------------------------------------------------
// PSG.readFile
// Desc		: ファイルの文字を、トラックごとの MML などに分ける。;@ で始まる行は、MMC ではただのメモに見える
// Param	: ファイルの中身
// Return	: tracks（6トラック分の文字列）、roll（ロールのトラックの番号）、beats（1小節の拍）、bars（小節の数。なければ 0）。自作の音色は PSG.tones に入る
//--------------------------------------------------------------------------------------------------
PSG.readFile = function (text) {
	const tracks = [[], [], [], [], [], []];
	const file = { tracks: null, roll: [], beats: 4, bars: 0 };
	let notes = [];
	PSG.resetOwn();
	for (const line of text.replace(/\r/g, '').split('\n')) {
		const wave = line.match(/^;@wave\s+(\d+)\s*=\s*([\d,\s]+)$/);
		const roll = line.match(/^;@roll\s+([0-5](?:\s*,\s*[0-5])*)\s*$/);
		const song = line.match(/^;@song\s+beats=(\d+)\s+bars=(\d+)\s*$/);
		const body = line.match(/^\s*([0-5])[ \t]?(.*)$/);
		if (wave) {
			const no = parseInt(wave[1], 10);
			const points = wave[2].split(',').map((x) => parseInt(x, 10));
			if (no >= PSG.FIRST_OWN && no < PSG.NUM_TONES && points.length === 32 && points.every((x) => x >= 0 && x <= 31)) {
				PSG.tones[no].wave = points;
			}
		}
		else if (roll) {
			file.roll = roll[1].split(',').map(Number);
		}
		else if (song) {
			file.beats = Math.max(1, Math.min(16, parseInt(song[1], 10)));
			file.bars = Math.min(PSG.MAX_BARS, parseInt(song[2], 10));
		}
		else if (body) {
			tracks[body[1]].push(...notes, body[2]);
			notes = [];
		}
		else if (/^\s*[;\/#]/.test(line)) {
			notes.push(';' + line.replace(/^\s*[;\/#]/, ''));
		}
	}
	file.tracks = tracks.map((lines) => lines.join('\n'));
	return file;
};

//--------------------------------------------------------------------------------------------------
// PSG.writeFile
// Desc		: ファイルの文字にする
// Param	: readFile が返すものと同じ形
// Return	: ファイルの中身
//--------------------------------------------------------------------------------------------------
PSG.writeFile = function (file) {
	const lines = [];
	const flat = PSG.tones[5].wave.join();
	for (let i = PSG.FIRST_OWN; i < PSG.NUM_TONES; i++) {
		if (PSG.tones[i].wave.join() !== flat) {
			lines.push(';@wave ' + i + ' = ' + PSG.tones[i].wave.join());
		}
	}
	if (file.roll.length) {
		lines.push(';@roll ' + file.roll.join());
		lines.push(';@song beats=' + file.beats + ' bars=' + file.bars);
	}
	file.tracks.forEach((text, no) => {
		if (text.trim() === '') {
			return;
		}
		if (lines.length) {
			lines.push('');
		}
		// 行頭の / と # は、番号が付くと行頭でなくなるので、; に直す
		text.split('\n').forEach((line) => lines.push(no + ' ' + line.replace(/^[\/#]/, ';')));
	});
	return lines.join('\n') + '\n';
};
