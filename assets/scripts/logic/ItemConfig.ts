import type { GameConfigRaw, GeneratorRaw, ItemDef } from './types';

/**
 * 合成链配置表：把 JSON 展开成「按 id 查物品」的表，并在启动时做校验。
 *
 * 为什么要校验：配置表是策划改的，写错一个 id 游戏就会在玩到一半时报错。
 * 启动时就检查一遍，有问题立刻抛错，比玩家碰到再查容易得多。
 */
export class ItemConfig {
    readonly raw: GameConfigRaw;
    private readonly items = new Map<string, ItemDef>();
    private readonly gens = new Map<string, GeneratorRaw>();

    constructor(raw: GameConfigRaw) {
        this.raw = raw;
        for (const chain of raw.chains) {
            const n = chain.items.length;
            if (n < 6 || n > 8) {
                throw new Error(`合成链 ${chain.id} 有 ${n} 级，要求 6-8 级`);
            }
            chain.items.forEach((it, i) => {
                this.addItem({
                    id: it.id,
                    name: it.name,
                    chain: chain.id,
                    chainName: chain.name,
                    level: i + 1,
                    maxLevel: n,
                    next: i + 1 < n ? chain.items[i + 1].id : null,
                    isGenerator: false,
                    sellPrice: raw.levelValue[i + 1] ?? 1,
                });
            });
        }
        for (const g of raw.generators) {
            this.addItem({
                id: g.id, name: g.name, chain: g.chain, chainName: '生成器',
                level: 1, maxLevel: 1, next: null, isGenerator: true, sellPrice: 0,
            });
            this.gens.set(g.id, g);
        }
        // 生成器产出的物品必须存在
        for (const g of raw.generators) {
            for (const o of g.outputs) {
                if (!this.items.has(o.item)) throw new Error(`生成器 ${g.id} 产出了不存在的物品 ${o.item}`);
            }
        }
    }

    private addItem(def: ItemDef): void {
        if (this.items.has(def.id)) throw new Error(`物品 id 重复：${def.id}`);
        this.items.set(def.id, def);
    }

    has(id: string): boolean {
        return this.items.has(id);
    }

    item(id: string): ItemDef {
        const def = this.items.get(id);
        if (!def) throw new Error(`未知物品 ${id}`);
        return def;
    }

    generator(id: string): GeneratorRaw | undefined {
        return this.gens.get(id);
    }

    isGenerator(id: string): boolean {
        return this.gens.has(id);
    }

    /** 两个物品能不能合成：同一个 id、不是生成器、还没到最高级 */
    canMerge(a: string, b: string): boolean {
        if (a !== b) return false;
        const def = this.items.get(a);
        return !!def && !def.isGenerator && def.next !== null;
    }

    /** 所有普通物品（不含生成器） */
    allItems(): ItemDef[] {
        // 注意：Creator 打包时 [...map.values()] 会被转成 [].concat(迭代器)，结果是错的，所以用 Array.from
        return Array.from(this.items.values()).filter((d) => !d.isGenerator);
    }

    allIds(): string[] {
        return Array.from(this.items.keys());
    }

    itemId(chain: string, level: number): string {
        const c = this.raw.chains.find((x) => x.id === chain);
        if (!c || level < 1 || level > c.items.length) throw new Error(`没有 ${chain} 第 ${level} 级`);
        return c.items[level - 1].id;
    }
}
