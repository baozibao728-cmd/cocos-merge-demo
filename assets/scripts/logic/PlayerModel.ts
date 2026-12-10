/** 金币、钻石、经验、等级 */
export class PlayerModel {
    coins = 0;
    gems = 0;
    xp = 0;
    level = 1;
    private readonly xpTable: number[];

    constructor(xpTable: number[]) {
        this.xpTable = xpTable;
    }

    /** 升到下一级需要的累计经验 */
    xpForNext(level = this.level): number {
        const t = this.xpTable;
        if (level < t.length) return t[level];
        return t[t.length - 1] + (level - t.length + 1) * 100;
    }

    /** 当前等级的起点经验（经验条用） */
    xpForCurrent(): number {
        return this.level <= 1 ? 0 : this.xpForNext(this.level - 1);
    }

    /** 加经验，返回升了几级 */
    addXp(n: number): number {
        this.xp += n;
        let up = 0;
        while (this.xp >= this.xpForNext()) {
            this.level++;
            up++;
        }
        return up;
    }

    spendCoins(n: number): boolean {
        if (this.coins < n) return false;
        this.coins -= n;
        return true;
    }

    spendGems(n: number): boolean {
        if (this.gems < n) return false;
        this.gems -= n;
        return true;
    }
}
