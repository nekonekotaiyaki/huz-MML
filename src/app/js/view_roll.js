//--------------------------------------------------------------------------------------------------
// File		: view_roll.js
// Desc		: ロールの画面。縦が音の高さ、横が時間のマス目に、音符を棒で置く
//--------------------------------------------------------------------------------------------------
'use strict';

PSG.viewRoll = (function () {

const LEFT = 56;			// 鍵盤の幅
const TOP = 22;				// 小節番号の高さ
const ROW = 14;				// 音1つの高さ
const LOW = 24;				// 一番下の音（o1 の c）
const ROWS = 96;			// o1 から o8 まで
const EDGE = 7;				// 右端のこの幅をつかむと、長さが変わる
const NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];

const song = PSG.song;
const $ = (id) => document.getElementById(id);

const view = {
	grid: 96,				// マス目の細かさ
	length: 96,				// 次に置く音符の長さ
	volume: 27,
	quant: 7,
	selected: [],			// 選んでいる音符（song の中のもの）
};
let gApp = null;			// 画面の親（main.js）
let gBeat = 48;				// 1拍の幅
let gDrag = null;
let gCopy = [];
let gHover = null;

//--------------------------------------------------------------------------------------------------
// isBlack
// Desc		: 黒い鍵盤か
// Param	: 音の高さ
// Return	: 黒なら true
//--------------------------------------------------------------------------------------------------
function isBlack(note) {
	return [1, 3, 6, 8, 10].includes(note % 12);
}

//--------------------------------------------------------------------------------------------------
// track
// Desc		: 選んでいるトラック
// Param	: なし
// Return	: トラック
//--------------------------------------------------------------------------------------------------
function track() {
	return song.tracks[gApp.track()];
}

//--------------------------------------------------------------------------------------------------
// toX
// Desc		: 時刻を、キャンバスの横の位置にする
// Param	: 時刻
// Return	: 位置
//--------------------------------------------------------------------------------------------------
function toX(step) {
	return LEFT + step * gBeat / PSG.QUARTER - $('roll-box').scrollLeft;
}

//--------------------------------------------------------------------------------------------------
// toY
// Desc		: 音の高さを、キャンバスの縦の位置にする
// Param	: 音の高さ
// Return	: 棒の上の端
//--------------------------------------------------------------------------------------------------
function toY(note) {
	return TOP + (LOW + ROWS - 1 - note) * ROW - $('roll-box').scrollTop;
}

//--------------------------------------------------------------------------------------------------
// point
// Desc		: マウスの場所を、時刻と音の高さにする
// Param	: マウスの出来事
// Return	: { x, y, step, note, area: 'key' か 'ruler' か 'grid' }
//--------------------------------------------------------------------------------------------------
function point(e) {
	const box = $('roll-box');
	const r = $('roll-view').getBoundingClientRect();
	const x = e.clientX - r.left;
	const y = e.clientY - r.top;
	const step = (x - LEFT + box.scrollLeft) * PSG.QUARTER / gBeat;
	const note = LOW + ROWS - 1 - Math.floor((y - TOP + box.scrollTop) / ROW);
	return { x, y, step: Math.max(0, step), note: Math.max(LOW, Math.min(LOW + ROWS - 1, note)), area: (x < LEFT) ? 'key' : (y < TOP) ? 'ruler' : 'grid' };
}

//--------------------------------------------------------------------------------------------------
// snap
// Desc		: 時刻を、マス目の左の端に合わせる
// Param	: 時刻
// Return	: 時刻
//--------------------------------------------------------------------------------------------------
function snap(step) {
	return Math.floor(step / view.grid) * view.grid;
}

//--------------------------------------------------------------------------------------------------
// hit
// Desc		: マウスの場所にある音符
// Param	: point の結果
// Return	: { note, edge: 右端なら true }。なければ null
//--------------------------------------------------------------------------------------------------
function hit(p) {
	const note = track().notes.find((n) => n.note === p.note && p.step >= n.step && p.step < n.step + n.len);
	if (!note) {
		return null;
	}
	const width = note.len * gBeat / PSG.QUARTER;
	return { note, edge: p.x > toX(note.step) + width - Math.min(EDGE, width / 3) };
}

//--------------------------------------------------------------------------------------------------
// layout
// Desc		: 曲の長さと拡大に合わせて、動かせる範囲を変える
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.layout = function () {
	$('roll-space').style.width = (LEFT + song.total() * gBeat / PSG.QUARTER + 40) + 'px';
	$('roll-space').style.height = (TOP + ROWS * ROW) + 'px';
	const cv = $('roll-view');
	const box = $('roll-box');
	cv.style.width = box.clientWidth + 'px';
	cv.style.height = box.clientHeight + 'px';
	cv.width = box.clientWidth * devicePixelRatio;
	cv.height = box.clientHeight * devicePixelRatio;
	view.draw();
};

//--------------------------------------------------------------------------------------------------
// center
// Desc		: 音符のあるところが見えるように、縦に動かす
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.center = function () {
	const notes = song.tracks.flatMap((t) => t.parsed.events.filter((e) => e.type === 'on').map((e) => e.value));
	const middle = notes.length ? (Math.min(...notes) + Math.max(...notes)) / 2 : 66;
	const box = $('roll-box');
	box.scrollTop = (LOW + ROWS - middle) * ROW - (box.clientHeight - TOP) / 2;
	box.scrollLeft = 0;
	view.draw();
};

//--------------------------------------------------------------------------------------------------
// follow
// Desc		: 鳴っているところが見えるように、横に動かす
// Param	: 今の位置
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.follow = function (step) {
	const box = $('roll-box');
	const x = toX(step);
	if (gDrag === null && (x < LEFT || x > box.clientWidth - 20)) {
		box.scrollLeft = Math.max(0, step * gBeat / PSG.QUARTER - 20);
	}
};

//--------------------------------------------------------------------------------------------------
// drawNote
// Desc		: 音符を1つ描く。鳴らさないすき間は、薄くする
// Param	: 描く先
//			: 始まり
//			: 長さ
//			: 音の高さ
//			: 切り方
//			: 色
//			: 濃さ
//			: 枠を付けるなら true
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawNote(g, step, len, note, quant, color, alpha, mark) {
	const x = toX(step);
	const width = len * gBeat / PSG.QUARTER;
	if (x + width < LEFT || x > g.canvas.width / devicePixelRatio) {
		return;
	}
	const y = toY(note);
	g.fillStyle = color;
	g.globalAlpha = alpha * 0.35;
	g.fillRect(x, y + 1, Math.max(2, width - 1), ROW - 2);
	g.globalAlpha = alpha;
	g.fillRect(x, y + 1, Math.max(2, width * quant / 8 - 1), ROW - 2);
	if (mark) {
		g.strokeStyle = '#ffffff';
		g.lineWidth = 2;
		g.strokeRect(x, y + 1, Math.max(2, width - 1), ROW - 2);
	}
	g.globalAlpha = 1;
}

//--------------------------------------------------------------------------------------------------
// draw
// Desc		: 全部描く
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.draw = function () {
	const cv = $('roll-view');
	const g = cv.getContext('2d');
	const width = cv.width / devicePixelRatio;
	const height = cv.height / devicePixelRatio;
	const now = gApp.track();
	g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
	g.fillStyle = '#12162a';
	g.fillRect(0, 0, width, height);

	// マス目
	const right = Math.min(width, toX(song.total()));
	for (let note = LOW; note < LOW + ROWS; note++) {
		const y = toY(note);
		if (y > height || y + ROW < TOP) {
			continue;
		}
		g.fillStyle = isBlack(note) ? '#171c31' : '#1f2540';
		g.fillRect(LEFT, y, right - LEFT, ROW);
		g.fillStyle = (note % 12 === 0) ? '#4a5488' : '#161a2e';
		g.fillRect(LEFT, y + ROW - 1, right - LEFT, 1);
	}
	const first = snap(Math.max(0, $('roll-box').scrollLeft * PSG.QUARTER / gBeat));
	for (let step = first; toX(step) <= right; step += view.grid) {
		if (view.grid * gBeat / PSG.QUARTER >= 5 && step % PSG.QUARTER !== 0) {
			g.fillStyle = '#272e4d';
			g.fillRect(toX(step), TOP, 1, height);
		}
	}
	for (let step = 0; step <= song.total(); step += PSG.QUARTER) {
		const x = toX(step);
		if (x >= LEFT && x <= right) {
			const bar = (step % song.barSteps() === 0);
			g.fillStyle = bar ? '#6b78b8' : '#39426b';
			g.fillRect(x, TOP, 1, height);
		}
	}

	// ほかのトラックは薄く、選んでいるトラックは濃く
	const last = song.steps();
	song.tracks.forEach((t, no) => {
		if (no === now && t.kind === 'roll') {
			return;
		}
		PSG.mmlToNotes(t.parsed, Math.min(last, song.total())).forEach((n) => drawNote(g, n.step, n.len, n.note, n.quant, gApp.color(no), (no === now) ? 0.55 : 0.22, false));
	});
	if (track().kind === 'roll') {
		track().notes.forEach((n) => drawNote(g, n.step, n.len, n.note, n.quant, gApp.color(now), 0.95, view.selected.includes(n)));
		if (gHover && gDrag === null) {
			drawNote(g, gHover.step, gHover.len, gHover.note, 8, '#ffffff', 0.16, false);
		}
	}
	if (gDrag && gDrag.type === 'box') {
		const x = Math.min(gDrag.from.x, gDrag.to.x);
		const y = Math.min(gDrag.from.y, gDrag.to.y);
		g.strokeStyle = '#ffffff';
		g.lineWidth = 1;
		g.strokeRect(x, y, Math.abs(gDrag.to.x - gDrag.from.x), Math.abs(gDrag.to.y - gDrag.from.y));
	}

	// 左の鍵盤。鳴っている音に色を付ける
	const live = gApp.sounding();
	g.textBaseline = 'middle';
	g.font = '10px "Yu Gothic UI", "Meiryo", "Noto Sans CJK JP", sans-serif';
	for (let note = LOW; note < LOW + ROWS; note++) {
		const y = toY(note);
		if (y > height || y + ROW < TOP) {
			continue;
		}
		const on = live.get(note);
		g.fillStyle = on || (isBlack(note) ? '#1a1e30' : '#eceef6');
		g.fillRect(0, y, LEFT - 2, ROW - 1);
		if (note % 12 === 0 || (gHover && gHover.note === note)) {
			g.fillStyle = (isBlack(note) && !on) ? '#ffffff' : '#30364f';
			g.fillText(NAMES[note % 12] + ((note % 12 === 0) ? ' ' + (note / 12 - 1) : ''), 6, y + ROW / 2);
		}
	}

	// 上の小節番号
	g.fillStyle = '#1b2036';
	g.fillRect(0, 0, width, TOP);
	g.font = '12px Consolas, monospace';
	const skip = (song.barSteps() * gBeat / PSG.QUARTER < 30) ? 4 : 1;
	for (let bar = 0; bar < song.bars; bar += skip) {
		const x = toX(bar * song.barSteps());
		if (x >= LEFT - 1 && x < width) {
			g.fillStyle = '#98a1c4';
			g.fillRect(x, 4, 1, TOP - 4);
			g.fillText(bar + 1, x + 4, TOP / 2 + 1);
		}
	}
	g.fillStyle = '#1b2036';
	g.fillRect(0, 0, LEFT, TOP);

	const at = gApp.position();
	if (at !== null) {
		const x = toX(at);
		if (x >= LEFT) {
			g.fillStyle = '#ffffff';
			g.fillRect(x, 0, 2, height);
		}
	}
};

//--------------------------------------------------------------------------------------------------
// make
// Desc		: 今の設定で、新しい音符を作る
// Param	: 始まり
//			: 音の高さ
//			: 長さ
// Return	: 音符
//--------------------------------------------------------------------------------------------------
function make(step, note, len) {
	return { step, len, note, tone: gApp.tone(), volume: view.volume, quant: view.quant };
}

//--------------------------------------------------------------------------------------------------
// place
// Desc		: 引っぱっている音符を、元の並びに重ねる
// Param	: 引っぱっている音符
// Return	: なし
//--------------------------------------------------------------------------------------------------
function place(moved) {
	track().notes = PSG.layNotes(gDrag.rest, moved);
	view.selected = moved.slice();
	gApp.edited();
}

//--------------------------------------------------------------------------------------------------
// erase
// Desc		: 音符を消す
// Param	: 音符の並び
// Return	: なし
//--------------------------------------------------------------------------------------------------
function erase(notes) {
	track().notes = track().notes.filter((n) => !notes.includes(n));
	view.selected = view.selected.filter((n) => !notes.includes(n));
	gApp.edited();
}

//--------------------------------------------------------------------------------------------------
// down
// Desc		: マウスを押した
// Param	: マウスの出来事
// Return	: なし
//--------------------------------------------------------------------------------------------------
function down(e) {
	const p = point(e);
	if (gDrag || p.x > $('roll-box').clientWidth || p.y > $('roll-box').clientHeight) {
		return;
	}
	e.preventDefault();
	if (document.activeElement) {
		document.activeElement.blur();
	}
	$('roll-view').setPointerCapture(e.pointerId);
	if (p.area === 'key') {
		gDrag = { type: 'key', note: p.note };
		gApp.press(p.note);
		return;
	}
	if (p.area === 'ruler') {
		if (e.button === 0) {
			gApp.play(Math.min(Math.round(p.step / PSG.QUARTER) * PSG.QUARTER, song.total() - 1));
		}
		return;
	}
	if (track().kind !== 'roll') {
		return;
	}
	const found = hit(p);
	if (e.button === 2) {
		song.begin();
		gDrag = { type: 'erase' };
		if (found) {
			erase([found.note]);
		}
		return;
	}
	if (e.button !== 0) {
		return;
	}
	if (e.shiftKey) {
		gDrag = { type: 'box', from: p, to: p };
		return;
	}
	if (!found) {
		if (p.step >= song.total() || !gApp.allowed()) {
			return;
		}
		song.begin();
		const step = snap(p.step);
		const note = make(step, p.note, Math.min(view.length, song.total() - step));
		gDrag = { type: 'new', from: p, rest: track().notes, base: [note], note: p.note };
		place([note]);
		gApp.press(p.note);
		return;
	}
	song.begin();
	if (!view.selected.includes(found.note)) {
		view.selected = [found.note];
	}
	const base = view.selected.slice();
	gDrag = { type: found.edge ? 'size' : 'move', from: p, grab: found.note, rest: track().notes.filter((n) => !base.includes(n)), base, note: found.note.note };
	gApp.press(found.note.note, found.note);
	gApp.picked(found.note);
	view.draw();
}

//--------------------------------------------------------------------------------------------------
// stretch
// Desc		: 長さを変える。右の端を、マス目に合わせる
// Param	: 基準の音符
//			: マウスの時刻
// Return	: 長さの差
//--------------------------------------------------------------------------------------------------
function stretch(note, step) {
	const end = Math.max(note.step + Math.min(view.grid, note.len), Math.round(step / view.grid) * view.grid);
	return Math.min(end, song.total()) - (note.step + note.len);
}

//--------------------------------------------------------------------------------------------------
// move
// Desc		: マウスを動かした
// Param	: マウスの出来事
// Return	: なし
//--------------------------------------------------------------------------------------------------
function move(e) {
	const p = point(e);
	if (gDrag === null) {
		const found = (p.area === 'grid' && track().kind === 'roll') ? hit(p) : null;
		const free = (p.area === 'grid' && track().kind === 'roll' && p.step < song.total());
		gHover = free && !found ? { step: snap(p.step), len: Math.min(view.length, song.total() - snap(p.step)), note: p.note } : { step: -1, len: 0, note: p.note };
		$('roll-view').style.cursor = (p.area !== 'grid') ? 'pointer' : found ? (found.edge ? 'ew-resize' : 'move') : free ? 'crosshair' : 'default';
		view.draw();
		return;
	}
	const d = gDrag;
	switch (d.type) {
	case 'key':
		if (p.note !== d.note) {
			d.note = p.note;
			gApp.press(p.note);
		}
		break;
	case 'erase': {
		const found = (p.area === 'grid') ? hit(p) : null;
		if (found) {
			erase([found.note]);
		}
		break;
	}
	case 'box': {
		d.to = p;
		const [a, b] = [Math.min(d.from.step, p.step), Math.max(d.from.step, p.step)];
		const [c, f] = [Math.min(d.from.note, p.note), Math.max(d.from.note, p.note)];
		view.selected = track().notes.filter((n) => n.step < b && n.step + n.len > a && n.note >= c && n.note <= f);
		gApp.picked(view.selected[0]);
		view.draw();
		break;
	}
	case 'new': {
		// 少しだけ動いたのは、押したときのぶれ。長さは変えない
		if (Math.abs(p.x - d.from.x) > 6) {
			d.pulled = true;
		}
		const len = d.base[0].len + (d.pulled ? stretch(d.base[0], p.step) : 0);
		view.length = len;
		place([{ ...d.base[0], len, note: p.note }]);
		if (p.note !== d.note) {
			d.note = p.note;
			gApp.press(p.note);
		}
		break;
	}
	case 'size': {
		const more = stretch(d.grab, p.step);
		const sized = d.base.map((n) => ({ ...n, len: Math.max(Math.min(view.grid, n.len), Math.min(n.len + more, song.total() - n.step)) }));
		view.length = sized[d.base.indexOf(d.grab)].len;
		place(sized);
		break;
	}
	case 'move': {
		const start = Math.min(...d.base.map((n) => n.step));
		const end = Math.max(...d.base.map((n) => n.step + n.len));
		const high = Math.max(...d.base.map((n) => n.note));
		const low = Math.min(...d.base.map((n) => n.note));
		const dx = Math.max(-start, Math.min(song.total() - end, Math.round((p.step - d.from.step) / view.grid) * view.grid));
		const dy = Math.max(LOW - low, Math.min(LOW + ROWS - 1 - high, p.note - d.from.note));
		place(d.base.map((n) => ({ ...n, step: n.step + dx, note: n.note + dy })));
		if (d.grab.note + dy !== d.note) {
			d.note = d.grab.note + dy;
			gApp.press(d.note, d.grab);
		}
		break;
	}
	}
}

//--------------------------------------------------------------------------------------------------
// up
// Desc		: マウスを離した
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function up() {
	if (gDrag === null) {
		return;
	}
	const type = gDrag.type;
	gDrag = null;
	gApp.release();
	if (type !== 'key' && type !== 'box') {
		song.end();
		gApp.edited();
	}
	view.draw();
}

//--------------------------------------------------------------------------------------------------
// change
// Desc		: 1回で終わる変更をする。取り消せるようにする
// Param	: 変更する関数
// Return	: なし
//--------------------------------------------------------------------------------------------------
function change(action) {
	song.begin();
	action();
	song.end();
	gApp.edited();
}

//--------------------------------------------------------------------------------------------------
// apply
// Desc		: 選んでいる音符の、音色や強さを変える
// Param	: 変える中身（{ volume: 20 } など）
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.apply = function (data) {
	if (track().kind === 'roll' && view.selected.length) {
		change(() => view.selected.forEach((n) => Object.assign(n, data)));
	}
};

//--------------------------------------------------------------------------------------------------
// paste
// Desc		: 写した音符を、写したもののすぐうしろに置く。続けて押すと、どんどん並ぶ
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function paste() {
	if (track().kind !== 'roll' || gCopy.length === 0) {
		return;
	}
	if (gCopy.some((n) => n.tone === PSG.NOISE) && !gApp.allowed(PSG.NOISE)) {
		return;
	}
	const start = Math.min(...gCopy.map((n) => n.step));
	const end = Math.max(...gCopy.map((n) => n.step + n.len));
	// 拍の切れ目に合わせて、うしろへ送る
	const shift = Math.ceil((end - Math.floor(start / PSG.QUARTER) * PSG.QUARTER) / PSG.QUARTER) * PSG.QUARTER;
	const moved = gCopy.map((n) => ({ ...n, step: n.step + shift })).filter((n) => n.step + n.len <= song.total());
	if (moved.length < gCopy.length) {
		gApp.message('小節が足りません。「小節」を増やしてください');
		return;
	}
	change(() => {
		track().notes = PSG.layNotes(track().notes, moved);
		view.selected = moved;
	});
	gCopy = moved.map((n) => ({ ...n }));
}

//--------------------------------------------------------------------------------------------------
// key
// Desc		: キーを押した
// Param	: キーの出来事
// Return	: ここで使ったら true
//--------------------------------------------------------------------------------------------------
view.key = function (e) {
	const ctrl = e.ctrlKey || e.metaKey;
	const roll = (track().kind === 'roll');
	const name = e.key.toLowerCase();
	if (gDrag) {
		return ctrl;
	}
	if (ctrl && (name === 'z' || name === 'y')) {
		const again = (name === 'y') || e.shiftKey;
		if (again ? song.redo() : song.undo()) {
			view.selected = [];
			gApp.edited(true);
		}
		return true;
	}
	if (ctrl && name === 'a' && roll) {
		view.selected = track().notes.slice();
		view.draw();
		return true;
	}
	if (ctrl && (name === 'c' || name === 'x') && roll) {
		if (view.selected.length) {
			gCopy = view.selected.map((n) => ({ ...n }));
			if (name === 'x') {
				change(() => erase(view.selected));
			}
		}
		return true;
	}
	if (ctrl && name === 'v') {
		paste();
		return true;
	}
	if ((name === 'delete' || name === 'backspace') && roll) {
		change(() => erase(view.selected));
		return true;
	}
	if (name === 'escape') {
		view.selected = [];
		view.draw();
		return true;
	}
	const moves = { arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] };
	if (moves[name] && roll && view.selected.length) {
		const [dx, dy] = moves[name];
		const moved = view.selected.map((n) => ({ ...n, step: n.step + dx * view.grid, note: n.note + dy * (e.shiftKey ? 12 : 1) }));
		if (moved.every((n) => n.step >= 0 && n.step + n.len <= song.total() && n.note >= LOW && n.note < LOW + ROWS)) {
			change(() => {
				track().notes = PSG.layNotes(track().notes.filter((n) => !view.selected.includes(n)), moved);
				view.selected = moved;
			});
		}
		return true;
	}
	return false;
};

//--------------------------------------------------------------------------------------------------
// zoom
// Desc		: 横の拡大を変える。指した場所は動かさない
// Param	: 倍率
//			: 指した場所（キャンバスの横の位置）
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.zoom = function (rate, x) {
	const box = $('roll-box');
	const step = (x - LEFT + box.scrollLeft) / gBeat;
	gBeat = Math.max(8, Math.min(240, gBeat * rate));
	view.layout();
	box.scrollLeft = step * gBeat - (x - LEFT);
	view.draw();
};

//--------------------------------------------------------------------------------------------------
// open
// Desc		: 画面の親とつなぐ
// Param	: 親。track、tone、color、press、release、play、edited、picked、allowed、message、position、sounding を持つ
// Return	: なし
//--------------------------------------------------------------------------------------------------
view.open = function (app) {
	gApp = app;
	const cv = $('roll-view');
	cv.addEventListener('pointerdown', down);
	cv.addEventListener('pointermove', move);
	cv.addEventListener('pointerup', up);
	cv.addEventListener('pointercancel', up);
	cv.addEventListener('pointerleave', () => {
		gHover = null;
		view.draw();
	});
	cv.addEventListener('contextmenu', (e) => e.preventDefault());
	$('roll-box').addEventListener('scroll', view.draw);
	$('roll-box').addEventListener('wheel', (e) => {
		if (e.ctrlKey || e.metaKey) {
			e.preventDefault();
			view.zoom((e.deltaY < 0) ? 1.2 : 1 / 1.2, Math.max(LEFT, point(e).x));
		}
	}, { passive: false });
	$('zoom-in').addEventListener('click', () => view.zoom(1.4, LEFT));
	$('zoom-out').addEventListener('click', () => view.zoom(1 / 1.4, LEFT));
};

return view;

})();
