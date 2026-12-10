/**
 * 可信时间：所有「过了多久」的计算（体力恢复、生成器冷却、礼包倒计时）都从这里取时间。
 *
 * 单机游戏防改系统时间，做了三层：
 *  1. 服务器对时：H5 版启动时读托管服务器响应头里的 Date，算出「服务器 - 本地」的差值 offset；
 *     之后 now() = 本地时间 + offset，玩家把系统时间往前拨也没用。（回到前台时会再对一次）
 *  2. 防倒退：记住见过的最大时间 lastTrusted。时间如果比它小（往回拨了），就「停」在 lastTrusted，
 *     直到真实时间追上来。所以「先往前拨领体力、再拨回来」这招，拨回来之后体力会停很久不涨，等于白拨。
 *  3. 体力有上限：就算前两层都没拦住（比如断网又往前拨），最多也只是把体力补满一次。
 *
 * 真正要 100% 防住，只能把体力放到服务器上算。这一点面试时要主动说。
 */
export class TimeService {
    /** 超过这个值的倒退才算「改时间」，避免系统自动校时的几秒误差被当成作弊 */
    static readonly ROLLBACK_TOLERANCE_MS = 60 * 1000;

    private readonly wall: () => number;
    private offset = 0;
    private lastTrusted = 0;
    /** 存档里的 lastSeen：对时以后从这里重新开始比，不能沿用被拨快的本地时间 */
    private floor = 0;
    synced = false;
    rollbackDetected = false;

    constructor(wall: () => number = () => Date.now()) {
        this.wall = wall;
    }

    /** 启动时把存档里的 lastSeen（上次在线时的可信时间）传进来 */
    init(lastSeen: number): void {
        this.floor = Math.max(0, lastSeen || 0);
        this.lastTrusted = this.floor;
        this.rollbackDetected = false;
        this.now(); // 立刻检查一次有没有倒退
    }

    /** 拿到服务器时间后调用 */
    syncServer(serverMs: number): void {
        this.offset = serverMs - this.wall();
        this.synced = true;
        // 对时前读到的本地时间可能是被拨快的，作废，重新从存档的 lastSeen 开始比较
        this.lastTrusted = this.floor;
        this.rollbackDetected = false;
        this.now();
    }

    /** 服务器和本地差多少毫秒（调试面板显示用） */
    get serverOffset(): number {
        return this.offset;
    }

    now(): number {
        const t = this.wall() + this.offset;
        if (t < this.lastTrusted) {
            if (this.lastTrusted - t > TimeService.ROLLBACK_TOLERANCE_MS) this.rollbackDetected = true;
            return this.lastTrusted;
        }
        this.lastTrusted = t;
        return t;
    }
}
