/**
 * 可设种子的随机数（mulberry32 算法）。
 * 同一个种子每次出来的序列都一样 → 单测、复现 bug、性能测试摆盘都能固定结果。
 */
export class Random {
    private s: number;

    constructor(seed: number) {
        this.s = seed >>> 0;
    }

    /** [0, 1) */
    next(): number {
        let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** [min, max] 的整数 */
    int(min: number, max: number): number {
        return min + Math.floor(this.next() * (max - min + 1));
    }

    pick<T>(arr: readonly T[]): T {
        return arr[Math.floor(this.next() * arr.length)];
    }

    /** 按权重抽一个，比如 [{item:'a',weight:80},{item:'b',weight:20}] */
    weighted<T extends { weight: number }>(arr: readonly T[]): T {
        const total = arr.reduce((s, x) => s + x.weight, 0);
        let roll = this.next() * total;
        for (const x of arr) {
            roll -= x.weight;
            if (roll < 0) return x;
        }
        return arr[arr.length - 1];
    }
}
