import type { Order, PieceSave } from './types';

/**
 * 本地存档：带版本号，读档时自动从旧版本一步步升级到最新版本。
 *
 * 版本历史（v1、v2 是为了演示迁移而设计的「假想旧版本」，结构是真实可读的）：
 *  - v1：最早的版本。棋盘是一维字符串数组（63 个，空格子是 ""），体力只存了一个数字，没有时间戳。
 *  - v2：棋盘改成二维数组 + 对象（生成器要存冷却状态）；体力加上时间戳；金币等放进 player。
 *  - v3（当前）：加了仓库、新手引导进度、礼包倒计时、lastSeen（防改时间用）。
 *
 * 迁移函数只负责「改结构」，不负责「改数值」；数值合不合法由 GameLogic.loadSave 再校验一遍。
 */
export const SAVE_VERSION = 3;

export interface SaveData {
    version: 3;
    savedAt: number;
    /** 最后一次在线时的可信时间（见 TimeService） */
    lastSeen: number;
    player: { coins: number; gems: number; xp: number; level: number };
    energy: { value: number; lastRegenAt: number };
    board: (PieceSave | null)[][];
    inventory: { slots: number; items: PieceSave[] };
    orders: (Order | null)[];
    nextOrderId: number;
    tutorialStep: number;
    giftReadyAt: number;
}

/** v1 的棋盘是 7 列；这是历史事实，所以写死，不能读当前配置 */
const V1_COLS = 7;

type AnySave = Record<string, any>;

/** key = 从哪个版本升级 */
const MIGRATIONS: Record<number, (d: AnySave) => AnySave> = {
    1: (d) => {
        const flat: string[] = Array.isArray(d.board) ? d.board : [];
        const rows = Math.ceil(flat.length / V1_COLS);
        const board: (PieceSave | null)[][] = [];
        for (let r = 0; r < rows; r++) {
            const row: (PieceSave | null)[] = [];
            for (let c = 0; c < V1_COLS; c++) {
                const id = flat[r * V1_COLS + c];
                row.push(id ? { id } : null); // 生成器的冷却状态 v1 没存，读档时会补默认值
            }
            board.push(row);
        }
        return {
            version: 2,
            savedAt: d.savedAt ?? 0,
            player: { coins: d.coins ?? 0, gems: 0, xp: 0, level: 1 },
            // v1 没存恢复时间，只能拿存档时间当起点
            energy: { value: d.energy ?? 0, lastRegenAt: d.savedAt ?? 0 },
            board,
            orders: [],
        };
    },
    2: (d) => ({
        ...d,
        version: 3,
        lastSeen: d.savedAt ?? 0,
        inventory: { slots: 4, items: [] },
        nextOrderId: 1,
        tutorialStep: 3, // 老玩家不用再看新手引导
        giftReadyAt: 0,
    }),
};

/** 把任意版本的存档升级到最新版本。返回升级后的数据和原来的版本号 */
export function migrate(raw: unknown): { data: SaveData; from: number } {
    if (!raw || typeof raw !== 'object' || typeof (raw as AnySave).version !== 'number') {
        throw new Error('存档格式不对：没有 version 字段');
    }
    let d: AnySave = JSON.parse(JSON.stringify(raw)); // 深拷贝，不改调用方传进来的对象
    const from = d.version as number;
    if (from > SAVE_VERSION) throw new Error(`存档版本 v${from} 比游戏（v${SAVE_VERSION}）新，可能是回退了版本`);
    while (d.version < SAVE_VERSION) {
        const step = MIGRATIONS[d.version];
        if (!step) throw new Error(`缺少 v${d.version} 的迁移函数`);
        d = step(d);
    }
    return { data: d as SaveData, from };
}

/** 一个 v1 存档样例：单测和「调试 → 载入 v1 旧存档」按钮都用它 */
export function sampleV1Save(savedAt: number): AnySave {
    const board = new Array<string>(63).fill('');
    board[3 * 7 + 3] = 'gen_oven';
    board[5 * 7 + 1] = 'gen_cream';
    board[5 * 7 + 5] = 'gen_choco';
    board[2 * 7 + 2] = 'bake_3';
    board[2 * 7 + 4] = 'bake_3';
    board[7 * 7 + 3] = 'cream_4';
    board[8 * 7 + 6] = 'choco_2';
    board[8 * 7 + 0] = 'old_item_removed'; // 配置表里已经删掉的物品，读档时应被丢弃
    return { version: 1, savedAt, coins: 321, energy: 12, board };
}

/** 存储接口：H5 是 localStorage，微信是 wx.setStorageSync…… 由平台层提供 */
export interface KVStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export interface LoadResult {
    data: SaveData | null;
    /** 原始版本号；新玩家为 null */
    from: number | null;
    error: string | null;
    /** 主存档坏了、用了备份 */
    usedBackup: boolean;
}

export class SaveSystem {
    private readonly storage: KVStorage;
    readonly key: string;

    constructor(storage: KVStorage, key: string) {
        this.storage = storage;
        this.key = key;
    }

    private get backupKey(): string {
        return this.key + '_bak';
    }

    load(): LoadResult {
        const main = this.tryRead(this.key);
        if (main.data || main.empty) {
            // 读成功了：顺手存一份备份（一次会话一次），主存档以后写坏了还能救回来
            if (main.data && main.text) this.safeSet(this.backupKey, main.text);
            return { data: main.data, from: main.from, error: null, usedBackup: false };
        }
        const bak = this.tryRead(this.backupKey);
        if (bak.data) return { data: bak.data, from: bak.from, error: main.error, usedBackup: true };
        return { data: null, from: null, error: main.error, usedBackup: false };
    }

    save(data: SaveData): boolean {
        return this.safeSet(this.key, JSON.stringify(data));
    }

    /** 直接写一段原始 JSON（调试用：写入 v1 旧存档） */
    writeRaw(obj: unknown): void {
        this.safeSet(this.key, JSON.stringify(obj));
    }

    clear(): void {
        try {
            this.storage.removeItem(this.key);
            this.storage.removeItem(this.backupKey);
        } catch (e) {
            /* 存储不可用时忽略 */
        }
    }

    private tryRead(key: string): {
        data: SaveData | null; from: number | null; error: string | null; empty: boolean; text: string | null;
    } {
        let text: string | null = null;
        try {
            text = this.storage.getItem(key);
        } catch (e) {
            return { data: null, from: null, error: '读取存储失败：' + String(e), empty: false, text: null };
        }
        if (!text) return { data: null, from: null, error: null, empty: true, text: null };
        try {
            const { data, from } = migrate(JSON.parse(text));
            return { data, from, error: null, empty: false, text };
        } catch (e) {
            return { data: null, from: null, error: String((e as Error).message ?? e), empty: false, text };
        }
    }

    private safeSet(key: string, text: string): boolean {
        try {
            this.storage.setItem(key, text);
            return true;
        } catch (e) {
            // Safari 无痕模式、存储满了都会抛错；游戏不能因为存不了档就崩
            return false;
        }
    }
}
