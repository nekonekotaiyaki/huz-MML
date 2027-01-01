//--------------------------------------------------------------------------------------------------
// File		: sample.js
// Desc		: 最初から入っている曲。メヌエットは Petzold の作で、著作権は切れている
//--------------------------------------------------------------------------------------------------
'use strict';

PSG.samples = {
	'メヌエット（ロール）': `;@roll 0,1,2,3,4,5
;@song beats=3 bars=16
;@wave 8 = 16,21,26,29,31,30,27,23,20,19,20,22,24,24,22,19,15,11,8,7,8,11,13,13,11,8,5,2,1,2,6,11
0 T132 V12 @1 v27 q7 l8
0 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
0 o5 c4dc<ba b4>c<bag f+4gabg a2.
0 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
0 o5 c4dc<ba b4>c<bag a4bagf+ g2. z
1 ; トラック0 と同じ譜面を、16分音符だけ遅らせて小さく鳴らす（やまびこ）
1 r16 @1 v19 q7 l8
1 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
1 o5 c4dc<ba b4>c<bag f+4gabg a2.
1 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
1 o5 c4dc<ba b4>c<bag a4bagf+ g2r8. z
2 @3 v31 q7 l4
2 o3 g2a b2. >c2. <b2.
2 o3 a2. g2. >d<bg >d<d8>c8<b8a8
2 o3 b2a gbg >c2. <b>c8<b8a8g8
2 o3 a2f+ g2b >cd<d g2<g z
3 ; 和音を足す。自作の音色 8
3 @8 v21 q6 l4
3 o4 rdd rdd ree rdd
3 o4 rcc r<bb> rdd rdd
3 o4 rdd rdd ree rdd
3 o4 rcc r<bb> rcc <b2. z
4 ; 太鼓のかわりのノイズ
4 @6 v22 q1 l4
4 o5 v22c<v17gg> v22c<v17gg> v22c<v17gg> v22c<v17g8g8g>
4 o5 v22c<v17gg> v22c<v17gg> v22c<v17gg> v22c<v17g8g8g> z
`,
	'メヌエット（MML）': `;@wave 8 = 16,21,26,29,31,30,27,23,20,19,20,22,24,24,22,19,15,11,8,7,8,11,13,13,11,8,5,2,1,2,6,11
0 T132 V12 @1 v27 q7 l8
0 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
0 o5 c4dc<ba b4>c<bag f+4gabg a2.
0 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
0 o5 c4dc<ba b4>c<bag a4bagf+ g2. z
1 ; トラック0 と同じ譜面を、16分音符だけ遅らせて小さく鳴らす（やまびこ）
1 r16 @1 v19 q7 l8
1 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
1 o5 c4dc<ba b4>c<bag f+4gabg a2.
1 o5 d4<gab>c d4<g4g4 >e4cdef+ g4<g4g4
1 o5 c4dc<ba b4>c<bag a4bagf+ g2r8. z
2 @3 v31 q7 l4
2 o3 g2a b2. >c2. <b2.
2 o3 a2. g2. >d<bg >d<d8>c8<b8a8
2 o3 b2a gbg >c2. <b>c8<b8a8g8
2 o3 a2f+ g2b >cd<d g2<g z
3 ; 和音を足す。自作の音色 8
3 @8 v21 q6 l4
3 o4 rdd rdd ree rdd
3 o4 rcc r<bb> rdd rdd
3 o4 rdd rdd ree rdd
3 o4 rcc r<bb> rcc <b2. z
4 ; 太鼓のかわりのノイズ
4 @6 v22 q1 l4
4 o5 v22c<v17gg> v22c<v17gg> v22c<v17gg> v22c<v17g8g8g>
4 o5 v22c<v17gg> v22c<v17gg> v22c<v17gg> v22c<v17g8g8g> z
`,
	'音色を順番に': `;@wave 8 = 16,21,26,29,31,30,27,23,20,19,20,22,24,24,22,19,15,11,8,7,8,11,13,13,11,8,5,2,1,2,6,11
0 T150 V12 q7 l8
0 @0 o4 cdefgab>c<
0 @1 cdefgab>c<
0 @2 cdefgab>c<
0 @3 cdefgab>c<
0 @4 cdefgab>c<
0 @5 cdefgab>c<
0 @7 cdefgab>c<
0 @8 cdefgab>c<
4 r1r1r1r1r1r1r1r1
4 @6 q7 l8 o3 cdefgab>c defgab>cd
`,
	'効果音：ジャンプ': `; トラック3 を使う。音を、細かく上がっていく
3 t240 @0 q8 l64 v22 o4 c d e f g a b >c d e f g v14 a b
`,
	'効果音：ひろった': `; トラック3 を使う。高い音を、だんだん小さくする
3 t200 @1 q8 l32 v25 o6 e g+ b >e8 v18 e16 v11 e16 v5 e16
`,
	'効果音：ばくはつ': `; ノイズの出る トラック4 を使う。低く、小さくしていく
4 t160 @6 q8 l32 v31 o4 b v30 g v28 e v26 c v24 <b v22 a v20 g v18 f v15 e v12 d l16 v9 c+ v5 c
`,
	'効果音：汽笛': `; トラック1 と 3 を、同時に使う
1 t120 @7 q8 o5 v24 a8 r16 a4 v17 a32 v10 a32 v4 a32
3 @7 q8 o5 v24 c+8 r16 c+4 v17 c+32 v10 c+32 v4 c+32
`,
};
