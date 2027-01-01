//--------------------------------------------------------------------------------------------------
// File		: main.js
// Desc		: 画面。楽譜・音色・鍵盤と、演奏する人（PSG.Player）をつなぐ
//--------------------------------------------------------------------------------------------------
'use strict';

(function () {

const COLORS = ['#ffd35a', '#7fd0ff', '#8be38b', '#ff9fb8', '#c5a5ff', '#ffab66'];
const KEEP = 'huz-mml-song';			// 書きかけを、ブラウザに残しておく名前
const $ = (id) => document.getElementById(id);

const gTracks = [];				// { text, under, lamp, length, error, parsed, shown }
let gPlayer = null;
let gAudio = null;
let gNode = null;
let gScope = new Float32Array(1024);
let gNow = 0;					// 選んでいるトラック
let gTone = 0;					// 選んでいる音色
let gLength = 4;
let gDot = false;
let gPressed = null;			// 弾いている { no, note }
let gTimer = 0;

//--------------------------------------------------------------------------------------------------
// ready
// Desc		: 音を出せるようにする。ブラウザは、何か押されるまで音を出させてくれない
// Param	: なし
// Return	: 出せるなら true（Promise）
//--------------------------------------------------------------------------------------------------
async function ready() {
	if (gAudio === null) {
		gAudio = new AudioContext({ sampleRate: 44100 });
		gNode = gAudio.createScriptProcessor(512, 0, 2);
		gNode.onaudioprocess = (e) => {
			const left = e.outputBuffer.getChannelData(0);
			gPlayer.render(left, e.outputBuffer.getChannelData(1));
			gScope.copyWithin(0, left.length);
			gScope.set(left, gScope.length - left.length);
		};
		gNode.connect(gAudio.destination);
	}
	if (gAudio.state !== 'running') {
		await gAudio.resume();
	}
}

//--------------------------------------------------------------------------------------------------
// songSteps
// Desc		: 曲の長さ。一番長いトラックに合わせる
// Param	: なし
// Return	: 長さ
//--------------------------------------------------------------------------------------------------
function songSteps() {
	return Math.max(PSG.QUARTER, ...gTracks.map((t) => t.parsed.steps));
}

//--------------------------------------------------------------------------------------------------
// play
// Desc		: 曲を鳴らす
// Param	: 始める位置
// Return	: なし
//--------------------------------------------------------------------------------------------------
async function play(from) {
	await ready();
	gPlayer.play(gTracks.map((t) => t.parsed), from);
}

//--------------------------------------------------------------------------------------------------
// toggle
// Desc		: 再生と停止を切り替える
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function toggle() {
	if (gPlayer.playing) {
		gPlayer.stop();
	}
	else {
		play(0);
	}
}

//--------------------------------------------------------------------------------------------------
// compile
// Desc		: トラックを読み直して、長さと間違いを出す
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
function compile(no) {
	const t = gTracks[no];
	t.parsed = PSG.parseMml(t.text.value, no);
	t.shown = undefined;
	const beats = t.parsed.steps / PSG.QUARTER;
	t.length.textContent = t.parsed.steps ? (Math.round(beats * 100) / 100) + ' 拍' + (t.parsed.loop ? ' くり返し' : '') : '';
	const e = t.parsed.errors[0];
	t.error.hidden = !e;
	t.error.textContent = e ? t.text.value.slice(e.pos, e.end).trim() + '　→　' + e.message : '';
}

//--------------------------------------------------------------------------------------------------
// changed
// Desc		: 楽譜か音色が変わった。鳴っている途中なら、同じ位置から新しい楽譜で続ける
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function changed() {
	drawRoll();
	clearTimeout(gTimer);
	gTimer = setTimeout(() => {
		try {
			localStorage.setItem(KEEP, PSG.writeFile(gTracks.map((t) => t.text.value)));
		}
		catch (e) {
			// 残せないブラウザでは、残さないだけ
		}
		if (gPlayer.playing) {
			gPlayer.play(gTracks.map((t) => t.parsed), gPlayer.step);
		}
	}, 250);
}

//--------------------------------------------------------------------------------------------------
// setSong
// Desc		: 曲を入れ替える
// Param	: ファイルの中身
// Return	: なし
//--------------------------------------------------------------------------------------------------
function setSong(text) {
	gPlayer.stop();
	PSG.readFile(text).forEach((mml, i) => {
		gTracks[i].text.value = mml;
		gTracks[i].text.scrollTop = 0;
		compile(i);
	});
	for (let i = PSG.FIRST_OWN; i < PSG.NUM_TONES; i++) {
		gPlayer.refresh(i);
	}
	drawTones();
	changed();
}

//--------------------------------------------------------------------------------------------------
// insert
// Desc		: 選んでいるトラックの、カーソルの位置に入れる。Ctrl+Z で戻せる入れ方をする
// Param	: 入れる文字
// Return	: なし
//--------------------------------------------------------------------------------------------------
function insert(mml) {
	const area = gTracks[gNow].text;
	area.focus({ preventScroll: true });
	if (!document.execCommand('insertText', false, mml)) {
		area.setRangeText(mml, area.selectionStart, area.selectionEnd, 'end');
		area.dispatchEvent(new Event('input'));
	}
}

//--------------------------------------------------------------------------------------------------
// lengthMml
// Desc		: 選んでいる長さを文字にする。L と同じなら、数字は省く
// Param	: 今の L
// Return	: 文字
//--------------------------------------------------------------------------------------------------
function lengthMml(standard) {
	return ((gLength === standard) ? '' : gLength) + (gDot ? '.' : '');
}

//--------------------------------------------------------------------------------------------------
// caret
// Desc		: カーソルの手前までを読んで、そこでのオクターブと L を知る
// Param	: なし
// Return	: PSG.parseMml の結果
//--------------------------------------------------------------------------------------------------
function caret() {
	const area = gTracks[gNow].text;
	return PSG.parseMml(area.value.slice(0, area.selectionStart), gNow);
}

//--------------------------------------------------------------------------------------------------
// typeNote
// Desc		: 音符を書き込む。オクターブは、1つ違いなら < >、離れていれば o で合わせる
// Param	: 音の高さ
// Return	: なし
//--------------------------------------------------------------------------------------------------
function typeNote(note) {
	const at = caret();
	const octave = Math.floor(note / 12) - 1;
	const names = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];
	const diff = octave - at.octave;
	const move = (diff === 0) ? '' : (diff === 1) ? '>' : (diff === -1) ? '<' : 'o' + octave;
	insert(move + names[note % 12] + lengthMml(at.length));
}

//--------------------------------------------------------------------------------------------------
// press
// Desc		: 鍵盤を押した
// Param	: 音の高さ
//			: 楽譜に書き込むなら true
// Return	: なし
//--------------------------------------------------------------------------------------------------
async function press(note, write) {
	release();
	// ノイズが出るのは 4 と 5 だけなので、ほかのトラックを選んでいたら 4 で鳴らす
	const no = (gTone === PSG.NOISE && gNow < 4) ? 4 : gNow;
	const held = gPressed = { no, note };
	const key = document.querySelector('.key[data-note="' + note + '"]');
	if (key) {
		key.classList.add('on');
	}
	await ready();
	if (gPressed === held) {
		gPlayer.press(no, gTone, note);
	}
	if (write) {
		typeNote(note);
	}
}

//--------------------------------------------------------------------------------------------------
// release
// Desc		: 鍵盤を離した
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function release() {
	if (gPressed === null) {
		return;
	}
	gPlayer.release(gPressed.no);
	gPressed = null;
	document.querySelectorAll('.key.on').forEach((k) => k.classList.remove('on'));
}

//--------------------------------------------------------------------------------------------------
// select
// Desc		: トラックを選ぶ
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
function select(no) {
	gNow = no;
	gTracks.forEach((t, i) => t.box.classList.toggle('now', i === no));
}

//--------------------------------------------------------------------------------------------------
// makeTracks
// Desc		: 6トラック分の欄を作る
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function makeTracks() {
	for (let i = 0; i < PSG.NUM_TRACKS; i++) {
		const box = document.createElement('div');
		box.className = 'track';
		box.style.setProperty('--color', COLORS[i]);
		box.innerHTML = '<div class="side"><span class="lamp"></span><b>' + i + '</b>' + ((i >= 4) ? ' <span class="dim">ノイズ可</span>' : '')
			+ '<label><input type="checkbox" checked> 鳴らす</label><span class="length dim"></span></div>'
			+ '<div class="body"><div class="under"></div><textarea class="text" spellcheck="false" aria-label="トラック ' + i + '"></textarea><div class="error" hidden></div></div>';
		$('tracks').append(box);
		const get = (name) => box.querySelector(name);
		const t = { box, text: get('.text'), under: get('.under'), lamp: get('.lamp'), length: get('.length'), error: get('.error'), parsed: null, shown: undefined };
		gTracks.push(t);
		t.text.addEventListener('focus', () => select(i));
		t.text.addEventListener('input', () => { compile(i); changed(); });
		t.text.addEventListener('scroll', () => { t.under.scrollTop = t.text.scrollTop; });
		get('.side').addEventListener('click', () => select(i));
		get('input').addEventListener('change', (e) => {
			gPlayer.mutes[i] = !e.target.checked;
			if (gPlayer.mutes[i] && gPlayer.channels[i].live === null) {
				gPlayer.write(i, 4, 0);
			}
			drawRoll();
		});
	}
}

//--------------------------------------------------------------------------------------------------
// drawUnder
// Desc		: 鳴っている音符に色を付け、間違いに波線を引く
// Param	: トラック
//			: 鳴っている音符（なければ null）
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawUnder(t, now) {
	if (t.shown === now) {
		return;
	}
	t.shown = now;
	const text = t.text.value;
	const spots = t.parsed.errors.map((e) => ({ pos: e.pos, end: e.end, tag: 'u' }));
	if (now) {
		spots.push({ pos: now.pos, end: now.end, tag: 'mark' });
	}
	spots.sort((a, b) => a.pos - b.pos);
	t.under.textContent = '';
	let at = 0;
	for (const s of spots) {
		if (s.pos < at) {
			continue;
		}
		const el = document.createElement(s.tag);
		el.textContent = text.slice(s.pos, s.end);
		t.under.append(text.slice(at, s.pos), el);
		at = s.end;
	}
	t.under.append(text.slice(at) + '\n');
	t.under.scrollTop = t.text.scrollTop;
}

//--------------------------------------------------------------------------------------------------
// drawRoll
// Desc		: 曲全体を、横に時間、縦に高さで描く
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawRoll() {
	const cv = $('roll');
	const width = cv.clientWidth * devicePixelRatio;
	const height = cv.clientHeight * devicePixelRatio;
	if (cv.width !== width || cv.height !== height) {
		cv.width = width;
		cv.height = height;
	}
	const g = cv.getContext('2d');
	const total = songSteps();
	const notes = gTracks.flatMap((t) => t.parsed.events.filter((e) => e.type === 'on').map((e) => e.value));
	const low = Math.min(...notes, 48) - 2;
	const high = Math.max(...notes, 72) + 2;
	const thick = Math.max(2 * devicePixelRatio, height / (high - low));
	g.clearRect(0, 0, width, height);
	for (let beat = 0; beat * PSG.QUARTER < total; beat += (total > PSG.QUARTER * 128) ? 16 : 1) {
		g.fillStyle = (beat % 4 === 0) ? '#333b62' : '#242a46';
		g.fillRect(Math.round(beat * PSG.QUARTER / total * width), 0, 1, height);
	}
	gTracks.forEach((t, no) => {
		g.fillStyle = COLORS[no];
		g.globalAlpha = gPlayer.mutes[no] ? 0.2 : 0.85;
		// くり返すトラックは、曲の終わりまで並べる
		for (let base = 0; base < total && t.parsed.steps > 0; base += t.parsed.steps) {
			let on = null;
			for (const e of t.parsed.events) {
				if (e.type === 'on') {
					on = e;
				}
				else if (e.type === 'off' && on) {
					const x = (base + on.step) / total * width;
					g.fillRect(x, height - (on.value - low) / (high - low) * height, Math.max(1, (e.step - on.step) / total * width - 1), thick);
				}
			}
			if (!t.parsed.loop) {
				break;
			}
		}
	});
	g.globalAlpha = 1;
	if (gPlayer.playing) {
		g.fillStyle = '#ffffff';
		g.fillRect((gPlayer.step % total) / total * width, 0, 2 * devicePixelRatio, height);
	}
}

//--------------------------------------------------------------------------------------------------
// drawShape
// Desc		: 波形を描く
// Param	: キャンバス
//			: 波形（ノイズは null）
//			: 線の色
//			: 目盛りを描くなら true
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawShape(cv, wave, color, grid) {
	const g = cv.getContext('2d');
	const w = cv.width / 32;
	const h = cv.height / 32;
	g.clearRect(0, 0, cv.width, cv.height);
	if (grid) {
		g.fillStyle = '#262c4a';
		for (let i = 4; i < 32; i += 4) {
			g.fillRect(i * w, 0, 1, cv.height);
			g.fillRect(0, i * h, cv.width, 1);
		}
		g.fillStyle = '#4a5488';
		g.fillRect(0, cv.height / 2, cv.width, 1);
	}
	for (let i = 0; i < 32; i++) {
		// ノイズは、それらしい絵を出しておくだけ
		const v = wave ? wave[i] : ((i * 2654435761 >>> 7) & 1) * 31;
		const y = (31 - v) * h;
		if (grid) {
			const from = Math.min(y, cv.height / 2);
			g.fillStyle = color + '40';
			g.fillRect(i * w, from, w, Math.max(y + h, cv.height / 2) - from);
		}
		g.fillStyle = color;
		g.fillRect(i * w, y, w - (grid ? 1 : 0), Math.max(h, 2));
	}
}

//--------------------------------------------------------------------------------------------------
// drawTones
// Desc		: 音色の一覧と、大きい絵を描く
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawTones() {
	const own = gTone >= PSG.FIRST_OWN;
	document.querySelectorAll('.tone').forEach((b, i) => {
		b.classList.toggle('on', i === gTone);
		drawShape(b.querySelector('canvas'), PSG.tones[i].wave, (i === gTone) ? '#ffd35a' : '#98a1c4', false);
	});
	drawShape($('wave'), PSG.tones[gTone].wave, own ? '#ffd35a' : '#98a1c4', true);
	$('wave').classList.toggle('own', own);
	$('tone-name').textContent = '@' + gTone + ' ' + PSG.tones[gTone].name;
	document.querySelectorAll('#wave-tools button').forEach((b) => { b.disabled = !own; });
	$('wave-note').textContent = own ? '上の絵を、マウスでなぞって描けます。描いているあいだ、その音が鳴ります。'
		: (gTone === PSG.NOISE) ? 'ザーッという音です。太鼓のかわりに。トラック 4 と 5 だけで鳴ります。'
		: '決まった形の音色です。自分で描くときは「自作」を選んでください。';
}

//--------------------------------------------------------------------------------------------------
// makeTones
// Desc		: 音色の一覧を作る
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function makeTones() {
	PSG.tones.forEach((tone, i) => {
		const b = document.createElement('button');
		b.className = 'tone';
		b.innerHTML = '<canvas width="64" height="32"></canvas>';
		b.append(i + ' ' + tone.name.replace('矩形波 ', '矩形'));
		b.addEventListener('pointerdown', () => {
			gTone = i;
			drawTones();
			press(60, false);
		});
		b.addEventListener('click', () => {
			gTone = i;
			drawTones();
		});
		$('tones').append(b);
	});
}

//--------------------------------------------------------------------------------------------------
// waveEdited
// Desc		: 自作の波形が変わった。鳴っている音にも、すぐ入れる
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function waveEdited() {
	gPlayer.refresh(gTone);
	if (gPressed) {
		gPlayer.press(gPressed.no, gTone, gPressed.note);
	}
	drawTones();
	changed();
}

//--------------------------------------------------------------------------------------------------
// bindWave
// Desc		: 波形を、マウスでなぞって描けるようにする
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function bindWave() {
	const cv = $('wave');
	let last = null;
	const point = (e) => {
		const r = cv.getBoundingClientRect();
		const limit = (v) => Math.max(0, Math.min(31, Math.floor(v * 32)));
		return { x: limit((e.clientX - r.left) / r.width), y: 31 - limit((e.clientY - r.top) / r.height) };
	};
	// 速く動かしても穴があかないように、前の点との間を埋める
	const draw = (to) => {
		const wave = PSG.tones[gTone].wave;
		const count = Math.max(1, Math.abs(to.x - last.x));
		for (let i = 0; i <= count; i++) {
			wave[Math.round(last.x + (to.x - last.x) * i / count)] = Math.round(last.y + (to.y - last.y) * i / count);
		}
		last = to;
		waveEdited();
	};
	cv.addEventListener('pointerdown', (e) => {
		press(60, false);
		if (gTone < PSG.FIRST_OWN) {
			return;
		}
		cv.setPointerCapture(e.pointerId);
		last = point(e);
		draw(last);
	});
	cv.addEventListener('pointermove', (e) => {
		if (last) {
			draw(point(e));
		}
	});
	const finish = () => { last = null; };
	cv.addEventListener('pointerup', finish);
	cv.addEventListener('pointercancel', finish);

	document.querySelectorAll('[data-shape]').forEach((b) => b.addEventListener('click', () => {
		PSG.tones[gTone].wave = PSG.tones[b.dataset.shape].wave.slice();
		waveEdited();
	}));
	$('smooth').addEventListener('click', () => {
		const w = PSG.tones[gTone].wave;
		PSG.tones[gTone].wave = w.map((v, i) => Math.round((w[(i + 31) % 32] + v * 2 + w[(i + 1) % 32]) / 4));
		waveEdited();
	});
}

//--------------------------------------------------------------------------------------------------
// makePiano
// Desc		: 鍵盤を作る。C2 から B6 まで
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function makePiano() {
	const piano = $('piano');
	const width = 100 / 35;
	let white = 0;
	for (let note = 36; note < 96; note++) {
		const black = [1, 3, 6, 8, 10].includes(note % 12);
		const key = document.createElement('div');
		key.className = 'key ' + (black ? 'black' : 'white');
		key.dataset.note = note;
		key.style.width = (black ? width * 0.62 : width) + '%';
		key.style.left = (black ? white * width - width * 0.31 : white * width) + '%';
		if (!black) {
			white++;
			key.textContent = (note % 12 === 0) ? 'o' + (note / 12 - 1) : '';
		}
		piano.append(key);
	}
	piano.addEventListener('pointerdown', (e) => {
		if (e.target.dataset.note) {
			e.preventDefault();
			press(Number(e.target.dataset.note), $('typing').checked);
		}
	});
	// 押したまま動かすと、つるつる弾ける。書き込むのは、最初に押した音だけ
	piano.addEventListener('pointerover', (e) => {
		if (gPressed && (e.buttons & 1) && e.target.dataset.note) {
			press(Number(e.target.dataset.note), false);
		}
	});
}

//--------------------------------------------------------------------------------------------------
// makeLengths
// Desc		: 音符の長さのボタンを作る
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function makeLengths() {
	const names = { 1: '全', 2: '2分', 4: '4分', 8: '8分', 16: '16分', 32: '32分' };
	for (const n of Object.keys(names)) {
		const b = document.createElement('button');
		b.textContent = names[n];
		b.classList.toggle('on', Number(n) === gLength);
		b.addEventListener('click', () => {
			gLength = Number(n);
			$('lengths').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
		});
		$('lengths').append(b, ' ');
	}
}

//--------------------------------------------------------------------------------------------------
// backspace
// Desc		: カーソルの手前の、音符や命令を1つ消す
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function backspace() {
	const area = gTracks[gNow].text;
	const before = area.value.slice(0, area.selectionStart);
	const one = before.match(/([<>]|o\d+)*([a-g][+#-]*|r)\d*\.*\s*$/i) || before.match(/[a-zA-Z@]\d+(,\d+)?\s*$/) || before.match(/[\s\S]$/);
	if (one) {
		area.focus({ preventScroll: true });
		area.setSelectionRange(before.length - one[0].length, before.length);
		if (!document.execCommand('delete')) {
			insert('');
		}
	}
}

//--------------------------------------------------------------------------------------------------
// bindKeys
// Desc		: パソコンのキーで弾く。文字を書いているときは、じゃましない
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function bindKeys() {
	const codes = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
		'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU', 'KeyI'];
	let down = null;
	window.addEventListener('keydown', (e) => {
		if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
			e.preventDefault();
			toggle();
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('manual').open || /^(TEXTAREA|SELECT)$/.test(e.target.tagName)) {
			return;
		}
		const at = codes.indexOf(e.code);
		if (at >= 0) {
			e.preventDefault();
			down = e.code;
			press(60 + at, false);
		}
	});
	window.addEventListener('keyup', (e) => {
		if (e.code === down) {
			down = null;
			release();
		}
	});
}

//--------------------------------------------------------------------------------------------------
// bindButtons
// Desc		: 上と下のボタン
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function bindButtons() {
	$('play').addEventListener('click', toggle);
	$('top').addEventListener('click', () => play(0));
	$('roll').addEventListener('click', (e) => {
		const r = e.target.getBoundingClientRect();
		play(Math.floor((e.clientX - r.left) / r.width * songSteps()));
	});
	$('new').addEventListener('click', () => {
		if (gTracks.every((t) => t.text.value.trim() === '') || confirm('今の曲を消して、まっさらにしますか？')) {
			setSong('0 t120 @0 v27 q7 l4\n');
		}
	});
	$('open').addEventListener('click', () => $('file').click());
	$('file').addEventListener('change', async (e) => {
		const file = e.target.files[0];
		e.target.value = '';
		if (!file) {
			return;
		}
		// 昔の MML は Shift_JIS のことが多い
		const bytes = await file.arrayBuffer();
		try {
			setSong(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
		}
		catch (err) {
			setSong(new TextDecoder('shift_jis').decode(bytes));
		}
	});
	$('save').addEventListener('click', () => {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([PSG.writeFile(gTracks.map((t) => t.text.value))], { type: 'text/plain' }));
		a.download = 'song.mml';
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});
	$('sample').append(new Option('選ぶ…', ''), ...Object.keys(PSG.samples).map((name) => new Option(name, name)));
	$('sample').addEventListener('change', (e) => {
		const name = e.target.value;
		e.target.value = '';
		if (name && confirm('今の曲と入れ替えますか？')) {
			setSong(PSG.samples[name]);
		}
	});
	$('help').addEventListener('click', () => $('manual').showModal());
	$('manual-close').addEventListener('click', () => $('manual').close());
	$('put-tone').addEventListener('click', () => insert('@' + gTone + ' '));
	$('dot').addEventListener('click', () => {
		gDot = !gDot;
		$('dot').classList.toggle('on', gDot);
	});
	$('rest').addEventListener('click', () => insert('r' + lengthMml(caret().length)));
	$('back').addEventListener('click', backspace);
	window.addEventListener('pointerup', release);
	window.addEventListener('pointercancel', release);
	window.addEventListener('blur', release);
	window.addEventListener('resize', drawRoll);
}

//--------------------------------------------------------------------------------------------------
// drawScope
// Desc		: いま出ている音の形を描く。下から上へ横切るところで合わせて、止まって見えるようにする
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawScope() {
	const cv = $('scope');
	const g = cv.getContext('2d');
	let from = 1;
	while (from < 700 && !(gScope[from - 1] < 0 && gScope[from] >= 0)) {
		from++;
	}
	g.clearRect(0, 0, cv.width, cv.height);
	g.strokeStyle = '#ffd35a';
	g.beginPath();
	for (let x = 0; x < cv.width; x++) {
		g.lineTo(x, cv.height / 2 - gScope[from + x] * cv.height / 2);
	}
	g.stroke();
}

//--------------------------------------------------------------------------------------------------
// frame
// Desc		: 画面を、鳴っている音に合わせる
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function frame() {
	const was = $('play').classList.contains('on');
	if (gPlayer.playing !== was) {
		$('play').classList.toggle('on', gPlayer.playing);
		$('play').firstChild.textContent = gPlayer.playing ? '■ 止める ' : '▶ 再生 ';
		drawRoll();
	}
	if (gPlayer.playing) {
		drawRoll();
	}
	gTracks.forEach((t, i) => {
		const ch = gPlayer.channels[i];
		t.lamp.classList.toggle('on', ch.live !== null || (ch.now !== null && !gPlayer.mutes[i]));
		drawUnder(t, ch.now);
	});
	drawScope();
	requestAnimationFrame(frame);
}

//--------------------------------------------------------------------------------------------------
// start
// Desc		: 始まり。書きかけがあれば、それを出す
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
async function start() {
	gPlayer = new PSG.Player(await PSG.openCore());
	makeTracks();
	makeTones();
	makeLengths();
	makePiano();
	bindWave();
	bindKeys();
	bindButtons();
	select(0);
	let song = null;
	try {
		song = localStorage.getItem(KEEP);
	}
	catch (e) {
		// 読めないブラウザでは、見本から
	}
	setSong(song || Object.values(PSG.samples)[0]);
	// 確かめ用に、外から見えるようにしておく
	PSG.player = gPlayer;
	frame();
}
start();

})();
