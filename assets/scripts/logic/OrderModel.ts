import type { BoardModel } from './BoardModel';
import type { ItemConfig } from './ItemConfig';
import type { Random } from './Random';
import type { Cell, Order } from './types';

/**
 * 订单：顶部 3 个顾客，每人要 1-2 个指定物品。棋盘上凑齐了就能交付，拿金币和经验，然后换一个新顾客。
 * 难度跟着玩家等级走：等级越高，要的物品等级越高、越可能一次要两个。
 */
export class OrderModel {
    static readonly SLOT_COUNT = 3;
    slots: (Order | null)[] = new Array<Order | null>(OrderModel.SLOT_COUNT).fill(null);
    nextId = 1;
    private readonly cfg: ItemConfig;
    private readonly rng: Random;

    constructor(cfg: ItemConfig, rng: Random) {
        this.cfg = cfg;
        this.rng = rng;
    }

    /** 根据物品算奖励：金币 = 物品价值 × 2 + 2，经验 = 物品等级之和 */
    make(needs: string[], customer: string): Order {
        let coins = 2;
        let xp = 0;
        for (const id of needs) {
            const def = this.cfg.item(id);
            coins += (this.cfg.raw.levelValue[def.level] ?? 1) * 2;
            xp += def.level;
        }
        return { id: this.nextId++, customer, needs, coins, xp };
    }

    generate(playerLevel: number): Order {
        const maxL = Math.min(6, 2 + Math.floor((playerLevel + 1) / 2)); // Lv1→3, Lv3→4, Lv5→5, Lv7+→6
        const minL = Math.max(2, maxL - 2);
        const count = playerLevel >= 3 && this.rng.next() < 0.45 ? 2 : 1;
        const needs: string[] = [];
        for (let i = 0; i < count; i++) {
            const chain = this.rng.pick(this.cfg.raw.chains).id;
            needs.push(this.cfg.itemId(chain, this.rng.int(minL, maxL)));
        }
        return this.make(needs, this.pickCustomer());
    }

    /** 选一个当前没在排队的顾客 */
    private pickCustomer(): string {
        const busy = new Set(this.slots.filter((o): o is Order => !!o).map((o) => o.customer));
        const free = this.cfg.raw.customers.filter((c) => !busy.has(c.id));
        return this.rng.pick(free.length ? free : this.cfg.raw.customers).id;
    }

    /**
     * 棋盘上凑不凑得齐这个订单。凑得齐就返回要拿走的格子（同一格不会被用两次），凑不齐返回 null。
     */
    match(order: Order, board: BoardModel): Cell[] | null {
        const used = new Set<string>();
        const cells: Cell[] = [];
        for (const id of order.needs) {
            const cell = board.findAll(id).find((c) => !used.has(`${c.r},${c.c}`));
            if (!cell) return null;
            used.add(`${cell.r},${cell.c}`);
            cells.push(cell);
        }
        return cells;
    }
}
