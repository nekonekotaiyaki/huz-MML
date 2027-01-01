//--------------------------------------------------------------------------------------------------
// File		: wave.js
// Desc		: 音色。波形は32個の点で、高さは 0-31。0-7 は決まった形、8-15 は自分で描く
//--------------------------------------------------------------------------------------------------
'use strict';

//--------------------------------------------------------------------------------------------------
// PSG.makeWave
// Desc		: 式から、32個の点を作る
// Param	: 0-1 の位置を受けて -1～1 を返す関数
// Return	: 32個の値（0-31）
//--------------------------------------------------------------------------------------------------
PSG.makeWave = function (shape) {
	const wave = [];
	for (let i = 0; i < 32; i++) {
		wave.push(Math.max(0, Math.min(31, Math.round(15.5 + 15.5 * shape((i + 0.5) / 32)))));
	}
	return wave;
};

PSG.NOISE = 6;			// ノイズの音色番号。波形を使わず、トラック4と5だけで鳴る
PSG.FIRST_OWN = 8;		// ここから自作
PSG.NUM_TONES = 16;

PSG.tones = [
	{ name: '矩形波', wave: PSG.makeWave((x) => (x < 0.5) ? 1 : -1) },
	{ name: '矩形波 25%', wave: PSG.makeWave((x) => (x < 0.25) ? 1 : -1) },
	{ name: '矩形波 12%', wave: PSG.makeWave((x) => (x < 0.125) ? 1 : -1) },
	{ name: '三角波', wave: PSG.makeWave((x) => (x < 0.25) ? x * 4 : (x < 0.75) ? 2 - x * 4 : x * 4 - 4) },
	{ name: 'のこぎり波', wave: PSG.makeWave((x) => x * 2 - 1) },
	{ name: '正弦波', wave: PSG.makeWave((x) => Math.sin(x * Math.PI * 2)) },
	{ name: 'ノイズ', wave: null },
	{ name: 'オルガン', wave: PSG.makeWave((x) => (Math.sin(x * Math.PI * 2) + Math.sin(x * Math.PI * 4) + Math.sin(x * Math.PI * 8) * 0.6) / 2.2) },
];

//--------------------------------------------------------------------------------------------------
// PSG.resetOwn
// Desc		: 自作の音色を、全部まっさら（正弦波）に戻す
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
PSG.resetOwn = function () {
	for (let i = PSG.FIRST_OWN; i < PSG.NUM_TONES; i++) {
		PSG.tones[i] = { name: '自作 ' + (i - PSG.FIRST_OWN + 1), wave: PSG.tones[5].wave.slice() };
	}
};
PSG.resetOwn();
