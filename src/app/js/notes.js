//--------------------------------------------------------------------------------------------------
// File		: notes.js
// Desc		: ロールの音符と MML の行き来。音符は { step, len, note, tone, volume, quant }
//--------------------------------------------------------------------------------------------------
'use strict';

// 1つの音符で書ける長さ。長い順。3連符と、半端な長さの端数のための細かいものも入れておく
PSG.LENGTHS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256]
	.flatMap((n) => [{ n, dot: '', steps: PSG.QUARTER * 4 / n }, { n, dot: '.', steps: PSG.QUARTER * 6 / n }])
	.filter((x) => Number.isInteger(x.steps))
	.sort((a, b) => b.steps - a.steps || a.dot.length - b.dot.length);

//--------------------------------------------------------------------------------------------------
// PSG.splitLength
// Desc		: 長さを、音符で書ける長さに分ける。3 より細かい端数は捨てる
// Param	: 長さ
// Return	: PSG.LENGTHS の中身の並び
//--------------------------------------------------------------------------------------------------
PSG.splitLength = function (steps) {
	const list = [];
	for (const x of PSG.LENGTHS) {
		while (steps >= x.steps) {
			list.push(x);
			steps -= x.steps;
		}
	}
	return list;
};

//--------------------------------------------------------------------------------------------------
// PSG.notesToMml
// Desc		: 音符の並びを MML にする。1小節ごとに行を変える
// Param	: 音符（時刻順、重なりなし）
//			: { head: 先頭に書くもの、total: 全体の長さ、bar: 1小節の長さ、loop: くり返すなら true }
// Return	: MML
//--------------------------------------------------------------------------------------------------
PSG.notesToMml = function (notes, option) {
	if (notes.length === 0) {
		return option.head;
	}
	const names = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];

	// 一番よく使う長さを L にして、数字を省く
	const counts = {};
	notes.forEach((n) => PSG.splitLength(n.len).forEach((x) => { counts[x.n] = (counts[x.n] || 0) + 1; }));
	const standard = Number(Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 4);
	const write = (x) => ((x.n === standard) ? '' : x.n) + x.dot;

	const lines = [(option.head + ' l' + standard).trim()];
	const now = { octave: 4, tone: -1, volume: 31, quant: 8 };
	let line = '';
	let time = 0;
	const put = (mml, list) => {
		line += mml;
		time += list.reduce((sum, x) => sum + x.steps, 0);
	};
	const rest = (to) => {
		while (time < to) {
			// 長い休みも、小節の切れ目で分ける
			const end = Math.min(to, (Math.floor(time / option.bar) + 1) * option.bar);
			const list = PSG.splitLength(end - time);
			if (list.length === 0) {
				return;
			}
			put(list.map((x) => 'r' + write(x)).join(''), list);
			fold();
		}
	};
	let bar = 0;
	const fold = () => {
		if (Math.floor(time / option.bar) > bar) {
			bar = Math.floor(time / option.bar);
			lines.push(line.trim());
			line = '';
		}
	};
	for (const n of notes) {
		rest(n.step);
		let set = '';
		if (n.tone !== now.tone) {
			set += '@' + n.tone;
		}
		if (n.volume !== now.volume) {
			set += 'v' + n.volume;
		}
		if (n.quant !== now.quant) {
			set += 'q' + n.quant;
		}
		const octave = Math.floor(n.note / 12) - 1;
		const diff = octave - now.octave;
		const move = (diff === 0) ? '' : (diff === 1) ? '>' : (diff === -1) ? '<' : 'o' + octave;
		const list = PSG.splitLength(n.len);
		if (list.length === 0) {
			continue;
		}
		const name = names[n.note % 12];
		// 数字で終わるコマンドのあとに続けても読めるが、人が見やすいように空ける
		put((set ? ' ' + set + ' ' : '') + move + list.map((x) => name + write(x)).join('&'), list);
		Object.assign(now, { octave, tone: n.tone, volume: n.volume, quant: n.quant });
		fold();
	}
	rest(option.total);
	lines.push(line.trim() + (option.loop ? ' z' : ''));
	return lines.filter((x) => x.trim() !== '').map((x) => x.trim()).join('\n');
};

//--------------------------------------------------------------------------------------------------
// PSG.mmlToNotes
// Desc		: 読んだ MML を、音符の並びにする
// Param	: PSG.parseMml の結果
//			: 全体の長さ。くり返すトラックが短ければ、ここまで並べる
// Return	: 音符の並び
//--------------------------------------------------------------------------------------------------
PSG.mmlToNotes = function (parsed, total) {
	const ons = parsed.events.filter((e) => e.type === 'on' && e.len > 0);
	const notes = [];
	for (let base = 0; base < total && parsed.steps > 0; base += parsed.steps) {
		for (const e of ons) {
			if (base + e.step < total) {
				notes.push({ step: base + e.step, len: Math.min(e.len, total - base - e.step), note: e.value, tone: e.tone, volume: e.volume, quant: e.quant });
			}
		}
		if (!parsed.loop) {
			break;
		}
	}
	return notes;
};

//--------------------------------------------------------------------------------------------------
// PSG.layNotes
// Desc		: 音符を、並びに重ねる。PSG は1チャンネルで1つの音しか出ないので、ぶつかった古い音符は、縮めるか消す
// Param	: 元の並び
//			: 重ねる音符（同じ並びの中では、あとから始まる方を残す）
// Return	: 新しい並び（時刻順）
//--------------------------------------------------------------------------------------------------
PSG.layNotes = function (notes, adds) {
	const lay = (list, a) => list.flatMap((n) => {
		if (n.step + n.len <= a.step || n.step >= a.step + a.len) {
			return [n];
		}
		return (n.step < a.step) ? [{ ...n, len: a.step - n.step }] : [];
	}).concat([a]);
	return adds.slice().sort((a, b) => a.step - b.step).reduce(lay, notes).sort((a, b) => a.step - b.step);
};
