//--------------------------------------------------------------------------------------------------
// File		: glue.cpp
// Desc		: エミュレータの PSG コアを、ブラウザから呼べるようにする。コアのソースには手を入れない
//--------------------------------------------------------------------------------------------------
#include "emu/c6230/c6230_psg.h"

using namespace c62emu;

#ifdef	__wasm__
extern unsigned char __heap_base;
static unsigned char *gHeap = nullptr;

// PSG を作るときにしか使わないので、返さない
void *operator new(__SIZE_TYPE__ size)
{
	if (gHeap == nullptr) {
		gHeap = &__heap_base;
	}
	unsigned char *p = gHeap;
	gHeap += (size + 15) & ~(__SIZE_TYPE__)15;
	return (p);
}
void operator delete(void *) noexcept
{
}
void operator delete(void *, __SIZE_TYPE__) noexcept
{
}
extern "C" void *memset(void *p, int c, __SIZE_TYPE__ n)
{
	unsigned char *d = (unsigned char *)p;
	while (n--) {
		*d++ = (unsigned char)c;
	}
	return (p);
}
extern "C" void __cxa_pure_virtual()
{
	__builtin_trap();
}
extern "C" int __cxa_atexit(void (*)(void *), void *, void *)
{
	return (0);
}
#endif

static c6230::Register	*gReg = nullptr;
static c6230::Psg		*gPsg = nullptr;

extern "C" {

//--------------------------------------------------------------------------------------------------
// psg_open
// Desc		: PSG を作る
// Param	: なし
// Return	: なし
//--------------------------------------------------------------------------------------------------
__attribute__((visibility("default"))) void psg_open()
{
	gReg = new c6230::Register();
	for (u8 i = 0; i < 0x17; i++) {
		gReg->setReg(i, 0);
	}
	gPsg = new c6230::Psg(gReg);
}

//--------------------------------------------------------------------------------------------------
// psg_write
// Desc		: レジスタに書く
// Param	: レジスタ番号（0-9）
//			: 値
// Return	: なし
//--------------------------------------------------------------------------------------------------
__attribute__((visibility("default"))) void psg_write(u32 no, u32 value)
{
	gPsg->writeReg((u8)no, (u8)value);
}

//--------------------------------------------------------------------------------------------------
// psg_clock
// Desc		: 7.16MHz のクロックを進める。できた音は psg_frames で取る
// Param	: クロック数
// Return	: できたフレーム数
//--------------------------------------------------------------------------------------------------
__attribute__((visibility("default"))) u32 psg_clock(u32 cycles)
{
	gPsg->clearFrames();
	gPsg->onClock(cycles);
	return (gPsg->frameCount());
}

//--------------------------------------------------------------------------------------------------
// psg_frames
// Desc		: できた音（左右の s32 が交互に並ぶ）
// Param	: なし
// Return	: 先頭のアドレス
//--------------------------------------------------------------------------------------------------
__attribute__((visibility("default"))) const s32 *psg_frames()
{
	return (gPsg->frames());
}

}
