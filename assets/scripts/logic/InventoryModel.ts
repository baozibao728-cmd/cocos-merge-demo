import type { PieceSave } from './types';

/** 仓库：把棋盘上暂时用不到的东西收起来，腾出格子 */
export class InventoryModel {
    slots: number;
    items: PieceSave[] = [];
    readonly startSlots: number;
    readonly maxSlots: number;
    readonly slotPrice: number;

    constructor(startSlots: number, maxSlots: number, slotPrice: number) {
        this.slots = startSlots;
        this.startSlots = startSlots;
        this.maxSlots = maxSlots;
        this.slotPrice = slotPrice;
    }

    isFull(): boolean {
        return this.items.length >= this.slots;
    }

    add(p: PieceSave): boolean {
        if (this.isFull()) return false;
        this.items.push(p.gen ? { id: p.id, gen: { ...p.gen } } : { id: p.id });
        return true;
    }

    take(index: number): PieceSave | null {
        if (index < 0 || index >= this.items.length) return null;
        return this.items.splice(index, 1)[0];
    }

    /** 下一格扩容要多少金币；已经最大返回 -1。每多买一格贵一点 */
    nextSlotPrice(): number {
        if (this.slots >= this.maxSlots) return -1;
        return this.slotPrice * (this.slots - this.startSlots + 1);
    }
}
