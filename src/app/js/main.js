//--------------------------------------------------------------------------------------------------
// File		: main.js
// Desc		: 画面。楽譜・音色・鍵盤と、演奏する人（PSG.Player）をつなぐ
//--------------------------------------------------------------------------------------------------
'use strict';

(function () {

const COLORS = ['#ffd35a', '#7fd0ff', '#8be38b', '#ff9fb8', '#c5a5ff', '#ffab66'];
const KEEP = 'huz-mml-song';			// 書きかけを、ブラウザに残しておく名前
const $ = (id) => document.getElementById(id);

const song = PSG.song;
const gTracks = [];				// 画面の部品。{ box, text, under, lamp, length, error, chip, shown }。中身は song.tracks
let gScreen = 'roll';			// 'roll' か 'mml'
let gPlayer = null;
let gAudio = null;
let gNode = null;
let gScope = new Float32Array(1024);
let gNow = 0;					// 選んでいるトラック
let gTone = 0;					// 選んでいる音色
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
// play
// Desc		: 曲を鳴らす
// Param	: 始める位置
// Return	: なし
//--------------------------------------------------------------------------------------------------
async function play(from) {
	await ready();
	gPlayer.play(song.tracks.map((t) => t.parsed), from);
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
// message
// Desc		: 下の行に、知らせを出す。何も渡さなければ、操作の説明に戻す
// Param	: 文字
// Return	: なし
//--------------------------------------------------------------------------------------------------
function message(text) {
	$('hint').textContent = text || $('hint').dataset.normal;
	$('hint').classList.toggle('warn', !!text);
}

//--------------------------------------------------------------------------------------------------
// showTrack
// Desc		: トラック1つの、見出しと欄を今の中身に合わせる
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
function showTrack(no) {
	const t = gTracks[no];
	const data = song.tracks[no];
	const roll = (data.kind === 'roll');
	t.shown = undefined;
	t.box.classList.toggle('roll', roll);
	t.chip.textContent = roll ? 'ロール' : 'MML';
	const beats = data.parsed.steps / PSG.QUARTER;
	t.length.textContent = roll ? (data.notes.length ? data.notes.length + ' 音' : 'からっぽ')
		: data.parsed.steps ? (Math.round(beats * 100) / 100) + ' 拍' + (data.parsed.loop ? ' ↻' : '') : 'からっぽ';
	if (!roll && t.text.value !== data.text) {
		t.text.value = data.text;
	}
	// 何も置いていなければ、どちらで作るかは自由
	const empty = (data.notes.length === 0);
	t.box.classList.toggle('empty', empty);
	t.convert.textContent = empty ? 'ここに MML を書く' : 'MML に変える';
	const e = roll ? null : data.parsed.errors[0];
	t.error.hidden = !e;
	t.error.textContent = e ? data.text.slice(e.pos, e.end).trim() + '　→　' + e.message : '';
}

//--------------------------------------------------------------------------------------------------
// showSong
// Desc		: ロールの上の、曲の設定を合わせる。MML のトラックが決めているものは、変えられなくする
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function showSong() {
	const show = (id, type, value) => {
		const fixed = song.fromMml(type);
		$(id).disabled = (fixed !== null);
		$(id).title = (fixed !== null) ? 'MML のトラックで決められています' : '';
		if (document.activeElement !== $(id)) {
			$(id).value = (fixed !== null) ? fixed : value;
		}
	};
	show('tempo', 'tempo', song.tempo);
	show('main', 'main', song.main);
	for (const id of ['beats', 'bars']) {
		if (document.activeElement !== $(id)) {
			$(id).value = song[id];
		}
	}
	$('loop').checked = song.loop;
	const kind = song.tracks[gNow].kind;
	$('roll-cover').hidden = (kind === 'roll');
	const empty = (song.tracks[gNow].text.trim() === '');
	$('roll-cover-text').textContent = 'トラック ' + gNow + (empty ? ' は、まだからっぽです' : ' は MML で書いてあります');
	$('roll-convert').textContent = empty ? 'ロールで作る' : 'ロールに変える';
	$('put-tone').textContent = (gScreen === 'roll') ? '選んだ音符に付ける' : 'カーソルに入れる';
	$('put-tone').disabled = (kind !== gScreen);
}

//--------------------------------------------------------------------------------------------------
// changed
// Desc		: 楽譜か音色が変わった。鳴っている途中なら、同じ位置から新しい楽譜で続ける
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function changed() {
	song.compile();
	gTracks.forEach((t, i) => showTrack(i));
	showSong();
	drawRoll();
	PSG.viewRoll.draw();
	clearTimeout(gTimer);
	gTimer = setTimeout(() => {
		try {
			localStorage.setItem(KEEP, song.save());
		}
		catch (e) {
			// 残せないブラウザでは、残さないだけ
		}
		if (gPlayer.playing) {
			gPlayer.play(song.tracks.map((t) => t.parsed), gPlayer.step);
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
	song.load(text);
	PSG.viewRoll.selected = [];
	for (let i = PSG.FIRST_OWN; i < PSG.NUM_TONES; i++) {
		gPlayer.refresh(i);
	}
	gTracks.forEach((t, i) => {
		t.text.value = song.tracks[i].text;
		t.text.scrollTop = 0;
	});
	select(0);
	setScreen(song.tracks.some((t) => t.kind === 'roll') ? 'roll' : 'mml');
	drawTones();
	changed();
	PSG.viewRoll.layout();
	PSG.viewRoll.center();
}

//--------------------------------------------------------------------------------------------------
// setScreen
// Desc		: ロールと MML の画面を切り替える
// Param	: 'roll' か 'mml'
// Return	: なし
//--------------------------------------------------------------------------------------------------
function setScreen(name) {
	gScreen = name;
	document.body.dataset.screen = name;
	$('to-roll').classList.toggle('on', name === 'roll');
	$('to-mml').classList.toggle('on', name === 'mml');
	release();
	message('');
	showSong();
	drawRoll();
	if (name === 'roll') {
		PSG.viewRoll.layout();
	}
}

//--------------------------------------------------------------------------------------------------
// insert
// Desc		: 選んでいる MML のトラックの、カーソルの位置に入れる。Ctrl+Z で戻せる入れ方をする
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
// allowed
// Desc		: 選んでいるトラックで、この音色を使えるか。だめなら知らせる
// Param	: 音色番号（省くと、選んでいる音色）
// Return	: 使えるなら true
//--------------------------------------------------------------------------------------------------
function allowed(tone = gTone) {
	const ok = (tone !== PSG.NOISE || gNow >= 4);
	message(ok ? '' : 'ノイズは、トラック 4 と 5 だけで鳴ります');
	return ok;
}

//--------------------------------------------------------------------------------------------------
// press
// Desc		: 音を確かめる
// Param	: 音の高さ
//			: この音符の音色と強さで鳴らす（省くと、選んでいる音色）
// Return	: なし
//--------------------------------------------------------------------------------------------------
async function press(note, like) {
	release();
	const tone = like ? like.tone : gTone;
	// ノイズが出るのは 4 と 5 だけなので、ほかのトラックを選んでいたら 4 で鳴らす
	const no = (tone === PSG.NOISE && gNow < 4) ? 4 : gNow;
	const held = gPressed = { no, note, tone };
	const key = document.querySelector('.key[data-note="' + note + '"]');
	if (key) {
		key.classList.add('on');
	}
	await ready();
	if (gPressed === held) {
		gPlayer.press(no, tone, note, like ? like.volume : PSG.viewRoll.volume);
	}
}

//--------------------------------------------------------------------------------------------------
// select
// Desc		: トラックを選ぶ
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
function select(no) {
	if (no !== gNow) {
		PSG.viewRoll.selected = [];
	}
	gNow = no;
	gTracks.forEach((t, i) => t.box.classList.toggle('now', i === no));
	showSong();
	PSG.viewRoll.draw();
}

//--------------------------------------------------------------------------------------------------
// convert
// Desc		: トラックを、ロールか MML に変える
// Param	: トラック番号
// Return	: なし
//--------------------------------------------------------------------------------------------------
function convert(no) {
	const roll = (song.tracks[no].kind === 'roll');
	if (!roll) {
		const lost = song.losses(no);
		if (lost.length && !confirm('トラック ' + no + ' をロールに変えます。\n\nロールでは持てないので、次のものは消えます：\n・' + lost.join('\n・') + '\n\n変えますか？')) {
			return;
		}
	}
	song.begin();
	if (roll) {
		song.toMml(no);
	}
	else {
		song.toRoll(no);
	}
	song.end();
	select(no);
	changed();
	PSG.viewRoll.layout();
}

//--------------------------------------------------------------------------------------------------
// makeTracks
// Desc		: 6トラック分の欄を作る。ロールでは見出しだけ、MML では文字の欄も出す
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function makeTracks() {
	for (let i = 0; i < PSG.NUM_TRACKS; i++) {
		const box = document.createElement('div');
		box.className = 'track';
		box.style.setProperty('--color', COLORS[i]);
		box.innerHTML = '<div class="side"><span class="lamp"></span><b>' + i + '</b> <span class="chip"></span>'
			+ '<span class="length dim"></span><label><input type="checkbox" checked> 鳴らす</label></div>'
			+ '<div class="body"><div class="under"></div><textarea class="text" spellcheck="false" aria-label="トラック ' + i + '"></textarea><div class="error" hidden></div>'
			+ '<div class="cover"><span class="cover-text">ロールで作ってあります </span><button class="edit">ロールで開く</button> <button class="convert">MML に変える</button></div></div>';
		$('tracks').append(box);
		const get = (name) => box.querySelector(name);
		const t = { box, text: get('.text'), under: get('.under'), lamp: get('.lamp'), length: get('.length'), error: get('.error'), chip: get('.chip'), convert: get('.convert'), shown: undefined };
		gTracks.push(t);
		box.title = (i >= 4) ? 'このトラックでは、ノイズも鳴らせます' : '';
		t.text.addEventListener('focus', () => select(i));
		t.text.addEventListener('input', () => {
			song.tracks[i].text = t.text.value;
			changed();
		});
		t.text.addEventListener('scroll', () => { t.under.scrollTop = t.text.scrollTop; });
		get('.side').addEventListener('click', () => select(i));
		get('.edit').addEventListener('click', () => {
			select(i);
			setScreen('roll');
		});
		get('.convert').addEventListener('click', () => {
			convert(i);
			t.text.focus();
		});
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
// bindSong
// Desc		: ロールの上の、曲と音符の設定
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function bindSong() {
	const roll = PSG.viewRoll;
	const number = (id, min, max, done) => $(id).addEventListener('change', (e) => {
		const n = Math.max(min(), Math.min(max, Math.round(Number(e.target.value)) || 0));
		song.begin();
		done(n);
		song.end();
		e.target.value = n;
		changed();
		roll.layout();
	});
	// 小節は、置いてある音符が切れないところまでしか減らせない
	const used = () => Math.max(song.barSteps(), ...song.tracks.flatMap((t) => t.notes.map((n) => n.step + n.len)));
	number('tempo', () => 30, 300, (n) => { song.tempo = n; });
	number('main', () => 0, 15, (n) => { song.main = n; });
	number('bars', () => Math.ceil(used() / song.barSteps()), PSG.MAX_BARS, (n) => { song.bars = n; });
	number('beats', () => 1, 16, (n) => {
		const total = song.total();
		song.beats = n;
		song.bars = Math.min(PSG.MAX_BARS, Math.ceil(total / song.barSteps()));
	});
	$('loop').addEventListener('change', (e) => {
		song.begin();
		song.loop = e.target.checked;
		song.end();
		changed();
	});
	$('grid').addEventListener('change', (e) => {
		roll.grid = roll.length = Number(e.target.value);
		e.target.blur();
		roll.draw();
	});
	$('volume').addEventListener('input', (e) => {
		roll.volume = Number(e.target.value);
		$('volume-value').textContent = roll.volume;
	});
	$('volume').addEventListener('change', (e) => {
		roll.apply({ volume: roll.volume });
		e.target.blur();
	});
	$('quant').addEventListener('change', (e) => {
		roll.quant = Number(e.target.value);
		roll.apply({ quant: roll.quant });
		e.target.blur();
	});
	$('roll-convert').addEventListener('click', () => convert(gNow));
	$('roll-open-mml').addEventListener('click', () => {
		setScreen('mml');
		gTracks[gNow].text.focus();
	});
	$('to-roll').addEventListener('click', () => setScreen('roll'));
	$('to-mml').addEventListener('click', () => setScreen('mml'));

	roll.open({
		track: () => gNow,
		tone: () => gTone,
		color: (no) => COLORS[no],
		press, release, play, allowed, message,
		position: () => gPlayer.playing ? gPlayer.step % song.steps() : null,
		// 鍵盤に色を付ける音。{ 音の高さ → 色 }
		sounding: () => new Map(gPlayer.channels.flatMap((ch, i) => (ch.live !== null) ? [[ch.live, COLORS[i]]] : (ch.now && !gPlayer.mutes[i]) ? [[ch.now.value, COLORS[i]]] : [])),
		// 取り消しでは、曲の長さや、トラックの種類が変わることもある
		edited: (whole) => {
			changed();
			if (whole) {
				roll.layout();
			}
		},
		// 音符を選んだら、その強さと切り方を上に出す。次に置く音符も同じになる
		picked: (note) => {
			if (note) {
				roll.volume = note.volume;
				roll.quant = note.quant;
				$('volume').value = note.volume;
				$('volume-value').textContent = note.volume;
				$('quant').value = note.quant;
				gTone = note.tone;
				drawTones();
			}
		},
	});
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
// drawUnder
// Desc		: 鳴っている音符に色を付け、間違いに波線を引く
// Param	: トラック
//			: 鳴っている音符（なければ null）
//			: 読んだ結果
// Return	: なし
//--------------------------------------------------------------------------------------------------
function drawUnder(t, now, parsed) {
	if (t.shown === now) {
		return;
	}
	t.shown = now;
	const text = t.text.value;
	const spots = parsed.errors.map((e) => ({ pos: e.pos, end: e.end, tag: 'u' }));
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
	const total = song.steps();
	const notes = song.tracks.flatMap((t) => t.parsed.events.filter((e) => e.type === 'on').map((e) => e.value));
	const low = Math.min(...notes, 48) - 2;
	const high = Math.max(...notes, 72) + 2;
	const thick = Math.max(2 * devicePixelRatio, height / (high - low));
	g.clearRect(0, 0, width, height);
	for (let beat = 0; beat * PSG.QUARTER < total; beat += (total > PSG.QUARTER * 128) ? 16 : 1) {
		g.fillStyle = (beat % 4 === 0) ? '#333b62' : '#242a46';
		g.fillRect(Math.round(beat * PSG.QUARTER / total * width), 0, 1, height);
	}
	song.tracks.forEach((t, no) => {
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
			press(60);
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
		gPlayer.press(gPressed.no, gTone, gPressed.note, PSG.viewRoll.volume);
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
		press(60);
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
			press(Number(e.target.dataset.note));
		}
	});
	// 押したまま動かすと、つるつる弾ける
	piano.addEventListener('pointerover', (e) => {
		if (gPressed && (e.buttons & 1) && e.target.dataset.note) {
			press(Number(e.target.dataset.note));
		}
	});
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
		if (e.key === 'F5' || e.key === 'F6') {
			e.preventDefault();
			setScreen((e.key === 'F5') ? 'roll' : 'mml');
			return;
		}
		if (e.altKey || $('manual').open || e.target.matches('textarea, select, input[type="number"], input[type="range"]')) {
			return;
		}
		if (gScreen === 'roll' && PSG.viewRoll.key(e)) {
			e.preventDefault();
			return;
		}
		if (e.ctrlKey || e.metaKey || e.repeat) {
			return;
		}
		const at = codes.indexOf(e.code);
		if (at >= 0) {
			e.preventDefault();
			down = e.code;
			press(60 + at);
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
// download
// Desc		: ファイルとして渡す
// Param	: 名前
//			: 中身
// Return	: なし
//--------------------------------------------------------------------------------------------------
function download(name, data) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

//--------------------------------------------------------------------------------------------------
// writeGame
// Desc		: ゲーム用の .psg に書く。鳴らせないものは、書く前に知らせる
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
function writeGame() {
	const wrong = song.tracks.findIndex((t) => t.parsed.errors.length);
	if (wrong >= 0) {
		alert('トラック ' + wrong + ' に読めないところがあるので、書けません。\n\n' + song.tracks[wrong].parsed.errors[0].message);
		return;
	}
	if (song.tracks.every((t) => t.parsed.steps === 0)) {
		alert('まだ、音が1つもありません。');
		return;
	}
	const made = PSG.encode(song.tracks.map((t) => t.parsed));
	if (made === null) {
		alert('曲が長すぎて、64KB に入りません。');
		return;
	}
	download('song.psg', made.bytes);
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
		play(Math.floor((e.clientX - r.left) / r.width * song.steps()));
	});
	$('new').addEventListener('click', () => {
		if (song.tracks.every((t) => t.text.trim() === '' && t.notes.length === 0) || confirm('今の曲を消して、まっさらにしますか？')) {
			setSong(';@roll 0,1,2,3,4,5\n;@song beats=4 bars=8\n');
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
	$('save').addEventListener('click', () => download('song.mml', song.save()));
	$('game').addEventListener('click', writeGame);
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
	$('put-tone').addEventListener('click', () => {
		if (gScreen === 'mml') {
			insert('@' + gTone + ' ');
		}
		else if (PSG.viewRoll.selected.length === 0) {
			message('先に、音符を選んでください');
		}
		else if (allowed()) {
			PSG.viewRoll.apply({ tone: gTone });
		}
	});
	window.addEventListener('pointerup', release);
	window.addEventListener('pointercancel', release);
	window.addEventListener('blur', release);
	window.addEventListener('resize', () => {
		drawRoll();
		PSG.viewRoll.layout();
	});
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
		PSG.viewRoll.draw();
	}
	if (gPlayer.playing) {
		drawRoll();
		if (gScreen === 'roll') {
			PSG.viewRoll.follow(gPlayer.step % song.steps());
			PSG.viewRoll.draw();
		}
	}
	gTracks.forEach((t, i) => {
		const ch = gPlayer.channels[i];
		t.lamp.classList.toggle('on', ch.live !== null || (ch.now !== null && !gPlayer.mutes[i]));
		if (song.tracks[i].kind === 'mml') {
			drawUnder(t, ch.now, song.tracks[i].parsed);
		}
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
	makePiano();
	bindWave();
	bindKeys();
	bindButtons();
	bindSong();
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
