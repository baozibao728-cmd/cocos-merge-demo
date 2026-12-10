/**
 * 纯数据类型定义（不依赖 cc 引擎，可以在 Node 里单测）。
 */

/** 棋盘坐标：r = 第几行（0 在最上面），c = 第几列（0 在最左边） */
export interface Cell {
    r: number;
    c: number;
}

/** 生成器的运行状态：还能点几次、什么时候冷却结束 */
export interface GenState {
    charges: number;
    /** 冷却结束的时间戳（毫秒）。0 表示没有在冷却 */
    readyAt: number;
}

/** 棋盘上的一个棋子 */
export interface Piece {
    /** 运行时唯一编号，显示层用它找到对应的节点 */
    uid: number;
    /** 配置表里的物品 id，比如 bake_3 */
    id: string;
    /** 只有生成器才有 */
    gen?: GenState;
}

/** 存档 / 仓库里保存的棋子（不需要 uid） */
export interface PieceSave {
    id: string;
    gen?: GenState;
}

// ---------------- 配置表 ----------------

export interface ChainItemRaw {
    id: string;
    name: string;
}

export interface ChainRaw {
    id: string;
    name: string;
    items: ChainItemRaw[];
}

export interface GeneratorRaw {
    id: string;
    name: string;
    chain: string;
    outputs: { item: string; weight: number }[];
    energyCost: number;
    capacity: number;
    cooldownSec: number;
    speedUpGems: number;
}

export interface CustomerRaw {
    id: string;
    name: string;
}

export interface GameConfigRaw {
    configVersion: number;
    board: { rows: number; cols: number };
    chains: ChainRaw[];
    generators: GeneratorRaw[];
    customers: CustomerRaw[];
    /** 第 n 级物品值多少金币（下标 = 等级） */
    levelValue: number[];
    energy: { max: number; regenSec: number; start: number; adReward: number };
    /** 升到下一级需要的累计经验（下标 = 当前等级） */
    xpTable: number[];
    levelUpReward: { gems: number; energy: number };
    inventory: { startSlots: number; maxSlots: number; slotPrice: number };
    gift: { energy: number; cooldownSec: number };
    start: { coins: number; gems: number };
}

/** 运行时用的物品定义（由配置表展开得到） */
export interface ItemDef {
    id: string;
    name: string;
    chain: string;
    chainName: string;
    level: number;
    maxLevel: number;
    /** 合成后变成什么；最高级为 null */
    next: string | null;
    isGenerator: boolean;
    /** 出售价格（生成器为 0，表示不能卖） */
    sellPrice: number;
}

// ---------------- 订单 ----------------

export interface Order {
    id: number;
    customer: string;
    /** 需要的物品 id 列表（可以重复，表示要两个） */
    needs: string[];
    coins: number;
    xp: number;
}

// ---------------- 拖拽结果 ----------------

export type DropResult =
    | { kind: 'move'; from: Cell; to: Cell }
    | { kind: 'merge'; from: Cell; to: Cell; result: Piece }
    | { kind: 'swap'; from: Cell; to: Cell }
    | { kind: 'bounce'; from: Cell; reason: 'empty' | 'outside' | 'same_cell' | 'max_level' };
