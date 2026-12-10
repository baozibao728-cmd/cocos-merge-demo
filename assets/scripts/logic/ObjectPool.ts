/**
 * 通用对象池：用完的对象不销毁，放回池子里，下次直接拿出来用。
 *
 * 为什么要池：在 Cocos 里 new 一个节点 + 挂组件、再 destroy，比把节点藏起来再拿出来贵得多；
 * 而且频繁创建销毁会产生大量垃圾对象，攒多了触发 GC，就会出现偶发的卡一下。
 *
 * create：池子空了怎么造一个新的；reset：放回池子时怎么「洗干净」。
 * 这个类不依赖 cc，棋子节点、合成特效节点都用它，单测里也能直接用。
 */
export class ObjectPool<T> {
    private readonly free: T[] = [];
    private readonly createFn: () => T;
    private readonly resetFn: (obj: T) => void;
    private readonly maxSize: number;
    /** 一共造过多少个（性能测试用来对比「池」和「不池」） */
    created = 0;

    constructor(create: () => T, reset: (obj: T) => void, maxSize = 256) {
        this.createFn = create;
        this.resetFn = reset;
        this.maxSize = maxSize;
    }

    get(): T {
        const obj = this.free.pop();
        if (obj !== undefined) return obj;
        this.created++;
        return this.createFn();
    }

    /** 放回池子。返回 false 表示池子满了，调用方自己负责销毁 */
    put(obj: T): boolean {
        this.resetFn(obj);
        if (this.free.length >= this.maxSize) return false;
        this.free.push(obj);
        return true;
    }

    /** 提前造好 n 个（比如进游戏时预热，避免第一次合成时卡一下） */
    prewarm(n: number): void {
        for (let i = 0; i < n; i++) {
            this.created++;
            const obj = this.createFn();
            this.resetFn(obj);
            this.free.push(obj);
        }
    }

    get size(): number {
        return this.free.length;
    }
}
