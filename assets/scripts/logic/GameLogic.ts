import { BoardModel } from './BoardModel';
import { EnergyModel } from './EnergyModel';
import { EventBus } from './EventBus';
import { InventoryModel } from './InventoryModel';
import type { ItemConfig } from './ItemConfig';
import { OrderModel } from './OrderModel';
import { PlayerModel } from './PlayerModel';
import type { Random } from './Random';
import { RedDotTree } from './RedDotTree';
import { SAVE_VERSION } from './SaveSystem';
import type { SaveData } from './SaveSystem';
import type { TimeService } from './TimeService';
import { TutorialModel } from './TutorialModel';
import type { Cell, DropResult, Order, Piece, PieceSave } from './types';

/** 游戏里所有事件和它们的参数。UI 只订阅，不直接改数据 */
export interface GameEvents {
    energy: { value: number; max: number };
    wallet: { coins: number; gems: number };
    xp: { level: number; xp: number; from: number; to: number };
    produce: { from: Cell; to: Cell; piece: Piece };
    drop: DropResult;
    removed: { cells: Cell[]; uids: number[]; reason: 'deliver' | 'sell' | 'store'; slot?: number };
    placed: { cell: Cell; piece: Piece };
    genState: { cell: Cell; piece: Piece };
    orders: { slot: number; order: Order | null; reason: 'new' | 'delivered' | 'load' };
    inventory: { slots: number; items: PieceSave[] };
    levelUp: { level: number; gems: number; energy: number };
    tutorial: { step: number };
    toast: { text: string };
}

export type TapResult =
    | { ok: true; to: Cell }
    | { ok: false; reason: 'not_generator' | 'cooling' | 'no_energy' | 'board_full' };

/**
 * 游戏逻辑的总入口（外观模式）：显示层只调用这里的方法，比如 tapGenerator、drop、deliver。
 * 里面再去协调棋盘、体力、订单、仓库、引导这些子模块，改完数据就通过 EventBus 广播。
 * 整个类不依赖 cc，tests/ 里直接用 Node 跑「生成 → 合成 → 交单」的完整流程。
 */
export class GameLogic {
    readonly cfg: ItemConfig;
    readonly time: TimeService;
    readonly rng: Random;
    readonly bus = new EventBus<GameEvents>();
    readonly redDots = new RedDotTree();

    readonly board: BoardModel;
    readonly energy: EnergyModel;
    readonly player: PlayerModel;
    readonly inventory: InventoryModel;
    readonly orders: OrderModel;
    readonly tutorial = new TutorialModel();
    giftReadyAt = 0;
    /** 数据改过、还没存档 */
    dirty = false;

    constructor(cfg: ItemConfig, time: TimeService, rng: Random) {
        this.cfg = cfg;
        this.time = time;
        this.rng = rng;
        const raw = cfg.raw;
        this.board = new BoardModel(raw.board.rows, raw.board.cols, cfg);
        this.energy = new EnergyModel(raw.energy.max, raw.energy.regenSec, raw.energy.start, time.now());
        this.player = new PlayerModel(raw.xpTable);
        this.inventory = new InventoryModel(raw.inventory.startSlots, raw.inventory.maxSlots, raw.inventory.slotPrice);
        this.orders = new OrderModel(cfg, rng);
    }

    // ================= 开局 / 读档 / 存档 =================

    newGame(): void {
        const raw = this.cfg.raw;
        const now = this.time.now();
        this.player.coins = raw.start.coins;
        this.player.gems = raw.start.gems;
        this.energy.value = raw.energy.start;
        this.energy.lastRegenAt = now;
        this.board.clear();
        const put = (r: number, c: number, id: string) => this.board.put({ r, c }, this.newPiece(id));
        put(4, 3, 'gen_oven');
        put(6, 1, 'gen_cream');
        put(6, 5, 'gen_choco');
        put(3, 2, 'bake_1'); // 引导第一步再生成一个麦穗，第二步就能合成面粉
        put(7, 1, 'cream_1');
        put(7, 2, 'cream_1');
        put(7, 5, 'choco_1');
        put(8, 5, 'choco_1');
        // 前三个订单固定：第一个配合新手引导，要面粉（2 级麦穗）
        this.orders.slots = [
            this.orders.make(['bake_2'], 'cus_bunny'),
            this.orders.make(['cream_2'], 'cus_bear'),
            this.orders.make(['choco_2'], 'cus_penguin'),
        ];
        this.tutorial.step = 0;
        this.giftReadyAt = 0;
        this.dirty = true;
        this.refreshDots();
    }

    /** 读档 + 数值校验（迁移函数只管结构，这里管数值合不合法） */
    loadSave(d: SaveData): void {
        const raw = this.cfg.raw;
        const num = (v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
            typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def;
        this.player.coins = num(d.player?.coins, raw.start.coins);
        this.player.gems = num(d.player?.gems, raw.start.gems);
        this.player.xp = num(d.player?.xp, 0);
        this.player.level = num(d.player?.level, 1, 1, 999);
        this.energy.value = num(d.energy?.value, raw.energy.start, 0, 9999);
        this.energy.lastRegenAt = num(d.energy?.lastRegenAt, this.time.now());
        this.board.loadSave(Array.isArray(d.board) ? d.board : []);
        // 生成器状态缺失（比如从 v1 迁移来的）就补默认值
        this.board.forEach((p) => this.ensureGen(p));
        this.inventory.slots = num(d.inventory?.slots, raw.inventory.startSlots, raw.inventory.startSlots, raw.inventory.maxSlots);
        this.inventory.items = (d.inventory?.items ?? []).filter((p) => this.cfg.has(p.id)).slice(0, this.inventory.slots);
        this.orders.nextId = num(d.nextOrderId, 1, 1);
        this.orders.slots = [];
        for (let i = 0; i < OrderModel.SLOT_COUNT; i++) {
            const o = d.orders?.[i];
            const valid = o && Array.isArray(o.needs) && o.needs.length > 0 && o.needs.every((id) => this.cfg.has(id));
            this.orders.slots.push(valid ? o : this.orders.generate(this.player.level));
        }
        this.tutorial.step = num(d.tutorialStep, 0, 0, 3);
        this.giftReadyAt = num(d.giftReadyAt, 0);
        this.refreshDots();
    }

    toSave(): SaveData {
        const now = this.time.now();
        return {
            version: SAVE_VERSION,
            savedAt: now,
            lastSeen: now,
            player: { coins: this.player.coins, gems: this.player.gems, xp: this.player.xp, level: this.player.level },
            energy: { value: this.energy.value, lastRegenAt: this.energy.lastRegenAt },
            board: this.board.toSave(),
            inventory: { slots: this.inventory.slots, items: this.inventory.items.map((p) => ({ ...p })) },
            orders: this.orders.slots.map((o) => (o ? { ...o, needs: [...o.needs] } : null)),
            nextOrderId: this.orders.nextId,
            tutorialStep: this.tutorial.step,
            giftReadyAt: this.giftReadyAt,
        };
    }

    /** 读档后调用一次：按离线时长补体力、结束冷却 */
    settleOffline(lastSeen: number): { offlineMs: number; energyGained: number; rollback: boolean } {
        const now = this.time.now();
        const energyGained = this.energy.settle(now);
        this.board.forEach((p) => this.refreshGen(p, now));
        if (energyGained > 0) this.dirty = true;
        return { offlineMs: Math.max(0, now - lastSeen), energyGained, rollback: this.time.rollbackDetected };
    }

    /** 性能测试用：把 63 格按固定顺序摆满 */
    fillForBench(): void {
        const ids = [...this.cfg.allItems().map((d) => d.id), ...this.cfg.raw.generators.map((g) => g.id)];
        this.board.clear();
        let i = 0;
        for (let r = 0; r < this.board.rows; r++) {
            for (let c = 0; c < this.board.cols; c++) this.board.put({ r, c }, this.newPiece(ids[i++ % ids.length]));
        }
        this.tutorial.skip();
    }

    // ================= 每秒调用 =================

    tick(): void {
        const now = this.time.now();
        if (this.energy.settle(now) > 0) {
            this.emitEnergy();
            this.dirty = true;
        }
        this.board.forEach((p, cell) => {
            if (this.refreshGen(p, now)) {
                this.bus.emit('genState', { cell, piece: p });
                this.dirty = true;
            }
        });
        this.refreshDots();
    }

    // ================= 玩家操作 =================

    tapGenerator(cell: Cell): TapResult {
        const p = this.board.get(cell);
        const g = p ? this.cfg.generator(p.id) : undefined;
        if (!p || !g) return { ok: false, reason: 'not_generator' };
        const now = this.time.now();
        this.ensureGen(p);
        this.refreshGen(p, now);
        const gen = p.gen!;
        if (gen.charges <= 0) return { ok: false, reason: 'cooling' };
        const to = this.board.findEmptyNear(cell);
        if (!to) return { ok: false, reason: 'board_full' };
        if (!this.energy.spend(g.energyCost, now)) return { ok: false, reason: 'no_energy' };

        // 引导第一步固定出 1 级物品，保证第二步一定能合成
        const outId = this.tutorial.current() === 'tap_generator' ? g.outputs[0].item : this.rng.weighted(g.outputs).item;
        const piece = this.board.create(outId);
        this.board.put(to, piece);
        gen.charges--;
        if (gen.charges === 0) gen.readyAt = now + g.cooldownSec * 1000;

        this.emitEnergy();
        this.bus.emit('produce', { from: cell, to, piece });
        this.bus.emit('genState', { cell, piece: p });
        this.advanceTutorial('tap_generator');
        this.changed();
        return { ok: true, to };
    }

    drop(from: Cell, to: Cell | null): DropResult {
        const res = this.board.drop(from, to);
        this.bus.emit('drop', res);
        if (res.kind === 'merge') this.advanceTutorial('merge');
        if (res.kind !== 'bounce') this.changed();
        return res;
    }

    canDeliver(slot: number): Cell[] | null {
        const o = this.orders.slots[slot];
        return o ? this.orders.match(o, this.board) : null;
    }

    deliver(slot: number): boolean {
        const order = this.orders.slots[slot];
        const cells = this.canDeliver(slot);
        if (!order || !cells) return false;
        const uids = cells.map((c) => (this.board.remove(c) as Piece).uid);
        this.bus.emit('removed', { cells, uids, reason: 'deliver', slot });

        this.player.coins += order.coins;
        const from = this.player.xpForCurrent();
        const ups = this.player.addXp(order.xp);
        this.orders.slots[slot] = null;
        this.bus.emit('orders', { slot, order: null, reason: 'delivered' });
        this.orders.slots[slot] = this.orders.generate(this.player.level);
        this.bus.emit('orders', { slot, order: this.orders.slots[slot], reason: 'new' });

        this.emitWallet();
        this.bus.emit('xp', { level: this.player.level, xp: this.player.xp, from, to: this.player.xpForNext() });
        for (let i = 0; i < ups; i++) {
            const rw = this.cfg.raw.levelUpReward;
            this.player.gems += rw.gems;
            this.energy.add(rw.energy, this.time.now());
            this.bus.emit('levelUp', { level: this.player.level - ups + 1 + i, gems: rw.gems, energy: rw.energy });
        }
        if (ups > 0) {
            this.emitWallet();
            this.emitEnergy();
        }
        this.advanceTutorial('deliver');
        this.changed();
        return true;
    }

    sell(cell: Cell): number {
        const p = this.board.get(cell);
        if (!p) return 0;
        const def = this.cfg.item(p.id);
        if (def.isGenerator) {
            this.bus.emit('toast', { text: '生成器不能出售' });
            return 0;
        }
        this.board.remove(cell);
        this.player.coins += def.sellPrice;
        this.bus.emit('removed', { cells: [cell], uids: [p.uid], reason: 'sell' });
        this.emitWallet();
        this.changed();
        return def.sellPrice;
    }

    store(cell: Cell): boolean {
        const p = this.board.get(cell);
        if (!p) return false;
        if (this.inventory.isFull()) {
            this.bus.emit('toast', { text: '仓库满了，可以在仓库里扩容' });
            return false;
        }
        this.inventory.add(p);
        this.board.remove(cell);
        this.bus.emit('removed', { cells: [cell], uids: [p.uid], reason: 'store' });
        this.emitInventory();
        this.changed();
        return true;
    }

    retrieve(index: number): boolean {
        const target = this.board.findEmptyNear({ r: this.board.rows - 1, c: Math.floor(this.board.cols / 2) });
        if (!target) {
            this.bus.emit('toast', { text: '棋盘满了，先合成或卖掉一些' });
            return false;
        }
        const saved = this.inventory.take(index);
        if (!saved) return false;
        const piece = this.board.create(saved.id, saved.gen);
        this.ensureGen(piece);
        this.board.put(target, piece);
        this.bus.emit('placed', { cell: target, piece });
        this.emitInventory();
        this.changed();
        return true;
    }

    /** 花钻石立刻结束生成器冷却 */
    speedUp(cell: Cell): boolean {
        const p = this.board.get(cell);
        const g = p ? this.cfg.generator(p.id) : undefined;
        if (!p || !g || !p.gen || p.gen.charges > 0) return false;
        if (!this.player.spendGems(g.speedUpGems)) {
            this.bus.emit('toast', { text: '钻石不够' });
            return false;
        }
        p.gen.charges = g.capacity;
        p.gen.readyAt = 0;
        this.bus.emit('genState', { cell, piece: p });
        this.emitWallet();
        this.changed();
        return true;
    }

    buySlot(): boolean {
        const price = this.inventory.nextSlotPrice();
        if (price < 0) return false;
        if (!this.player.spendCoins(price)) {
            this.bus.emit('toast', { text: `金币不够，需要 ${price}` });
            return false;
        }
        this.inventory.slots++;
        this.emitWallet();
        this.emitInventory();
        this.changed();
        return true;
    }

    giftReady(): boolean {
        return this.time.now() >= this.giftReadyAt;
    }

    claimGift(): boolean {
        if (!this.giftReady()) return false;
        const now = this.time.now();
        this.energy.add(this.cfg.raw.gift.energy, now);
        this.giftReadyAt = now + this.cfg.raw.gift.cooldownSec * 1000;
        this.emitEnergy();
        this.changed();
        return true;
    }

    /** 看完激励视频后调用（广告本身由平台层负责） */
    rewardAdEnergy(): void {
        this.energy.add(this.cfg.raw.energy.adReward, this.time.now());
        this.emitEnergy();
        this.changed();
    }

    /** 生成器还剩几次 / 冷却还剩多久（信息栏显示用） */
    genStatus(p: Piece): { charges: number; capacity: number; cooldownMs: number } | null {
        const g = this.cfg.generator(p.id);
        if (!g || !p.gen) return null;
        this.refreshGen(p, this.time.now());
        return {
            charges: p.gen.charges,
            capacity: g.capacity,
            cooldownMs: p.gen.charges > 0 ? 0 : Math.max(0, p.gen.readyAt - this.time.now()),
        };
    }

    // ================= 内部 =================

    private newPiece(id: string): Piece {
        const p = this.board.create(id);
        this.ensureGen(p);
        return p;
    }

    private ensureGen(p: Piece): void {
        const g = this.cfg.generator(p.id);
        if (g && !p.gen) p.gen = { charges: g.capacity, readyAt: 0 };
        if (!g && p.gen) delete p.gen;
    }

    /** 冷却到点了就把次数加满。返回是否有变化 */
    private refreshGen(p: Piece, now: number): boolean {
        const g = this.cfg.generator(p.id);
        if (!g || !p.gen) return false;
        if (p.gen.charges <= 0 && p.gen.readyAt > 0 && now >= p.gen.readyAt) {
            p.gen.charges = g.capacity;
            p.gen.readyAt = 0;
            return true;
        }
        return false;
    }

    private advanceTutorial(action: 'tap_generator' | 'merge' | 'deliver'): void {
        if (this.tutorial.notify(action)) this.bus.emit('tutorial', { step: this.tutorial.step });
    }

    private changed(): void {
        this.dirty = true;
        this.refreshDots();
    }

    /** 红点：订单能交付、礼包能领 */
    refreshDots(): void {
        for (let i = 0; i < OrderModel.SLOT_COUNT; i++) this.redDots.set(`orders/${i}`, !!this.canDeliver(i));
        this.redDots.set('menu/gift', this.giftReady());
    }

    emitEnergy(): void {
        this.bus.emit('energy', { value: this.energy.value, max: this.energy.max });
    }

    emitWallet(): void {
        this.bus.emit('wallet', { coins: this.player.coins, gems: this.player.gems });
    }

    emitInventory(): void {
        this.bus.emit('inventory', { slots: this.inventory.slots, items: this.inventory.items });
    }
}
