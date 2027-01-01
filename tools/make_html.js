//--------------------------------------------------------------------------------------------------
// File		: make_html.js
// Desc		: 画面の全部を、1つの HTML にまとめる（dist/MML.html）。ブラウザで開くだけで動く
//--------------------------------------------------------------------------------------------------
'use strict';

const fs = require('fs');
const path = require('path');

const gRoot = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(gRoot, 'src', 'app', name), 'utf8');

// 置き換える中身に $ が入っていても、そのまま入るように、関数で渡す
const html = read('index.html')
	.replace(/<link rel="stylesheet" href="([^"]+)">/, (all, name) => '<style>\n' + read(name) + '</style>')
	.replace(/<script src="([^"]+)"><\/script>/g, (all, name) => '<script>\n' + read(name) + '</script>');

fs.mkdirSync(path.join(gRoot, 'dist'), { recursive: true });
fs.writeFileSync(path.join(gRoot, 'dist', 'MML.html'), html);
console.log('dist/MML.html');
