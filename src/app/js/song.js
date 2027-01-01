//--------------------------------------------------------------------------------------------------
// File		: song.js
// Desc		: 編集している曲。トラックごとに、ロール（音符の並び）か MML（文字）のどちらかを持つ
//--------------------------------------------------------------------------------------------------
'use strict';

PSG.song = (function () {

const song = {
	tracks: [],				// { kind: 'roll' か 'mml', text, notes, parsed }
	tempo: 120,				// ここから下は、ロールのトラックが使う
	main: 12,
	beats: 4,
	bars: 8,
	loop: true,
};
const gUndo = [];
const gRedo = [];
let gBefore = null;

//--------------------------------------------------------------------------------------------------
// barSteps
// Desc		: 1小節の長さ
// Param	: なし
// Return	: 長さ
//--------------------------------------------------------------------------------------------------
song.barSteps = function () {
	return song.beats * PSG.QUARTER;
};

//--------------------------------------------------------------------------------------------------
// total
// Desc		: ロールの全体の長さ
// Param	: なし
// Return	: 長さ
//--------------------------------------------------------------------------------------------------
song.total = function () {
	return song.bars * song.barSteps();
};

//--------------------------------------------------------------------------------------------------
// steps
// Desc		: 曲の長さ。ロールと、一番長い MML のトラックの、長い方
// Param	: なし
// Return	: 長さ
//--------------------------------------------------------------------------------------------------
song.steps = function () {
	const roll = song.tracks.some((t) => t.kind === 'roll' && t.notes.length) || song.tracks.every((t) => t.kind === 'roll');
	return Math.max(PSG.QUARTER, roll ? song.total() : 0, ...song.tracks.map((t) => t.parsed.steps));
};

//--------------------------------------------------------------------------------------------------
// fromMml
// Desc		: テンポや全体の音量が、MML の方で決められているか
// Param	: 'tempo' か 'main'
// Return	: 決められていれば、最初の値。なければ null
//--------------------------------------------------------------------------------------------------
song.fromMml = function (type) {
	for (const t of song.tracks) {
		const e = (t.kind === 'mml') ? t.parsed.events.find((x) => x.type === type) : null;
		if (e) {
			return e.value;
		}
	}
	return null;
};

//--------------------------------------------------------------------------------------------------
// rollMml
// Desc		: ロールのトラックを MML にする。テンポと全体の音量は、最初のロールのトラックが書く
// Param	: トラック番号
// Return	: MML
//--------------------------------------------------------------------------------------------------
song.rollMml = function (no) {
	const first = song.tracks.findIndex((t) => t.kind === 'roll') === no;
	const head = [];
	if (first && song.fromMml('tempo') === null) {
		head.push('t' + song.tempo);
	}
	if (first && song.fromMml('main') === null) {
		head.push('V' + song.main);
	}
	return PSG.notesToMml(song.tracks[no].notes, { head: head.join(' '), total: song.total(), bar: song.barSteps(), loop: song.loop });
};

//--------------------------------------------------------------------------------------------------
// compile
// Desc		: 全部のトラックを読み直す。ロールは MML の決めごとに合わせるので、あとから読む
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.compile = function () {
	song.tracks.forEach((t, no) => {
		if (t.kind === 'mml') {
			t.parsed = PSG.parseMml(t.text, no);
		}
	});
	song.tracks.forEach((t, no) => {
		if (t.kind === 'roll') {
			t.parsed = PSG.parseMml(song.rollMml(no), no);
		}
	});
};

//--------------------------------------------------------------------------------------------------
// takeRoll
// Desc		: 読んである MML から、ロールのトラックにする
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.takeRoll = function (no) {
	const t = song.tracks[no];
	const first = (type) => t.parsed.events.find((e) => e.type === type && e.step === 0);
	song.tempo = first('tempo') ? first('tempo').value : song.tempo;
	song.main = first('main') ? first('main').value : song.main;
	t.notes = PSG.mmlToNotes(t.parsed, song.total());
	t.kind = 'roll';
	t.text = '';
};

//--------------------------------------------------------------------------------------------------
// toRoll
// Desc		: MML のトラックをロールに変える
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.toRoll = function (no) {
	const t = song.tracks[no];
	const alone = song.tracks.every((x) => x.kind === 'mml' || x.notes.length === 0);
	if (alone) {
		song.loop = t.parsed.steps ? t.parsed.loop : song.loop;
	}
	const need = alone ? Math.max(...song.tracks.map((x) => x.parsed.steps)) : Math.max(song.total(), t.parsed.steps);
	song.bars = Math.max(1, Math.min(PSG.MAX_BARS, Math.ceil(need / song.barSteps()) || song.bars));
	song.takeRoll(no);
	song.compile();
};

//--------------------------------------------------------------------------------------------------
// losses
// Desc		: ロールに変えると、なくなるもの
// Param	: トラック番号
// Return	: 名前の並び
//--------------------------------------------------------------------------------------------------
song.losses = function (no) {
	const t = song.tracks[no];
	const has = (test) => t.parsed.events.some(test);
	return [
		/;|^[\/#]/m.test(t.text) ? 'メモ' : '',
		has((e) => e.type === 'tempo' && e.step > 0) ? '途中で変わるテンポ' : '',
		has((e) => e.type === 'main' && e.step > 0) ? '途中で変わる全体の音量' : '',
		has((e) => e.type === 'reg') ? 'Y（レジスタに直接書く）' : '',
		t.parsed.errors.length ? '読めないところ' : '',
	].filter((x) => x);
};

//--------------------------------------------------------------------------------------------------
// toMml
// Desc		: ロールのトラックを MML に変える
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.toMml = function (no) {
	const t = song.tracks[no];
	t.text = song.rollMml(no);
	t.kind = 'mml';
	t.notes = [];
	song.compile();
};

//--------------------------------------------------------------------------------------------------
// load
// Desc		: ファイルから曲を作る
// Param	: ファイルの中身
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.load = function (text) {
	const file = PSG.readFile(text);
	gUndo.length = 0;
	gRedo.length = 0;
	// 何も書いていないトラックは、ほかのトラックに合わせる
	song.tracks = file.tracks.map((mml, no) => ({ kind: 'mml', text: mml, notes: [], parsed: PSG.parseMml(mml, no) }));
	const roll = song.tracks.filter((t, no) => file.roll.includes(no));
	song.tempo = 120;
	song.main = 12;
	song.beats = file.beats;
	const need = Math.ceil(Math.max(0, ...roll.map((t) => t.parsed.steps)) / song.barSteps());
	song.bars = Math.max(1, Math.min(PSG.MAX_BARS, Math.max(file.bars, need)) || 8);
	const filled = roll.filter((t) => t.parsed.steps);
	song.loop = filled.length ? filled.some((t) => t.parsed.loop) : true;
	file.roll.forEach((no) => song.takeRoll(no));
	song.compile();
};

//--------------------------------------------------------------------------------------------------
// save
// Desc		: 曲をファイルの文字にする
// Param	: なし
// Return	: ファイルの中身
//--------------------------------------------------------------------------------------------------
song.save = function () {
	const roll = [];
	const tracks = song.tracks.map((t, no) => {
		if (t.kind === 'roll') {
			roll.push(no);
			return song.rollMml(no);
		}
		return t.text;
	});
	return PSG.writeFile({ tracks, roll, beats: song.beats, bars: song.bars });
};

//--------------------------------------------------------------------------------------------------
// take
// Desc		: 今の曲を、あとで戻せるように写す
// Param	: なし
// Return	: 写したもの（文字列）
//--------------------------------------------------------------------------------------------------
function take() {
	const { tempo, main, beats, bars, loop } = song;
	return JSON.stringify({ tempo, main, beats, bars, loop, tracks: song.tracks.map(({ kind, text, notes }) => ({ kind, text, notes })) });
}

//--------------------------------------------------------------------------------------------------
// give
// Desc		: 写したものに戻す。文字のトラックの中身は、文字の欄の取り消しに任せるので、さわらない
// Param	: 写したもの
// Return	: なし
//--------------------------------------------------------------------------------------------------
function give(data) {
	const old = JSON.parse(data);
	old.tracks.forEach((t, no) => {
		if (t.kind === 'mml' && song.tracks[no].kind === 'mml') {
			t.text = song.tracks[no].text;
		}
	});
	Object.assign(song, old);
	song.compile();
}

//--------------------------------------------------------------------------------------------------
// begin
// Desc		: これから変える。end と組で使う
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.begin = function () {
	gBefore = take();
};

//--------------------------------------------------------------------------------------------------
// end
// Desc		: 変え終わった。何も変わっていなければ、取り消しには積まない
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
song.end = function () {
	if (gBefore !== null && gBefore !== take()) {
		gUndo.push(gBefore);
		gRedo.length = 0;
		if (gUndo.length > 200) {
			gUndo.shift();
		}
	}
	gBefore = null;
};

//--------------------------------------------------------------------------------------------------
// undo
// Desc		: 取り消す
// Param	: なし
// Return	: 取り消すものがあれば true
//--------------------------------------------------------------------------------------------------
song.undo = function () {
	if (gUndo.length === 0) {
		return false;
	}
	gRedo.push(take());
	give(gUndo.pop());
	return true;
};

//--------------------------------------------------------------------------------------------------
// redo
// Desc		: やり直す
// Param	: なし
// Return	: やり直すものがあれば true
//--------------------------------------------------------------------------------------------------
song.redo = function () {
	if (gRedo.length === 0) {
		return false;
	}
	gUndo.push(take());
	give(gRedo.pop());
	return true;
};

return song;

})();
