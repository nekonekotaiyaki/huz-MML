#!/bin/sh
# PSG コアを wasm にして、src/app/js/core.js に埋める。huz-c62emu が隣にあること。clang と lld が要る
set -e
cd "$(dirname "$0")/.."
EMU=${EMU:-../huz-c62emu}
WASMLD=${WASMLD:-wasm-ld}
OUT=$(mktemp -d)
for F in "$EMU"/src/emu/c6230/c6230_psg*.cpp core/glue.cpp; do
	clang++ --target=wasm32 -O2 -std=c++17 -fno-exceptions -fno-rtti -nostdinc++ -fvisibility=hidden \
		-isystem core/shim -I"$EMU/src" -c "$F" -o "$OUT/$(basename "$F" .cpp).o"
done
"$WASMLD" --no-entry --export-dynamic --strip-all --import-undefined --export=__wasm_call_ctors "$OUT"/*.o -o "$OUT/psg.wasm"
{
	printf '// make_core.sh が作る。huz-c62emu の PSG コア（GPL v3 or later）\n'
	printf "PSG.CORE = '%s';\n" "$(base64 -w0 "$OUT/psg.wasm")"
} > src/app/js/core.js
ls -l "$OUT/psg.wasm"
rm -r "$OUT"
