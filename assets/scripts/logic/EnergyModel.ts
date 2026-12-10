/**
 * 体力：每 regenSec 秒恢复 1 点，恢复到 max 为止；奖励可以让体力超过上限。
 *
 * 不用 setInterval 每秒 +1，而是只存两个数：当前体力 value、上次恢复的时间 lastRegenAt。
 * 要用体力时再按「现在 - lastRegenAt」一次性补算（settle）。
 * 好处：离线、切后台、手机锁屏都不用特殊处理，下次打开时补算一次就对了。
 */
export class EnergyModel {
    readonly max: number;
    readonly regenMs: number;
    value: number;
    lastRegenAt: number;

    constructor(max: number, regenSec: number, value: number, lastRegenAt: number) {
        this.max = max;
        this.regenMs = regenSec * 1000;
        this.value = value;
        this.lastRegenAt = lastRegenAt;
    }

    /** 按时间补体力，返回这次补了几点 */
    settle(now: number): number {
        if (this.value >= this.max) {
            // 满的时候不计时：从「掉到上限以下」那一刻才开始算
            this.lastRegenAt = now;
            return 0;
        }
        if (now <= this.lastRegenAt) return 0; // 时间没往前走（或被往回拨）就什么都不补
        const n = Math.floor((now - this.lastRegenAt) / this.regenMs);
        if (n <= 0) return 0;
        const before = this.value;
        this.value = Math.min(this.max, this.value + n);
        // 没补满：保留余数（比如过了 2.5 个周期，只前进 2 个周期，剩下半个周期继续算）
        this.lastRegenAt = this.value >= this.max ? now : this.lastRegenAt + n * this.regenMs;
        return this.value - before;
    }

    spend(cost: number, now: number): boolean {
        this.settle(now);
        if (this.value < cost) return false;
        this.value -= cost;
        return true;
    }

    /** 奖励体力（看广告、升级、礼包），允许超过上限 */
    add(n: number, now: number): void {
        this.settle(now);
        this.value += n;
        if (this.value >= this.max) this.lastRegenAt = now;
    }

    /** 距离下一点体力还有多少毫秒；满了返回 0 */
    msToNext(now: number): number {
        if (this.value >= this.max) return 0;
        const passed = Math.max(0, now - this.lastRegenAt) % this.regenMs;
        return this.regenMs - passed;
    }
}
