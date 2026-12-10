import { director, Director, Node, Sprite } from 'cc';
import { ObjectPool } from '../logic/ObjectPool';
import { Res } from '../view/Res';
import { makeNode, makeSprite, setPos } from '../view/UI';

export interface PoolBenchResult {
    mode: 'pool' | 'new';
    perFrame: number;
    frames: number;
    avgMs: number;
    p50Ms: number;
    p95Ms: number;
    maxMs: number;
    nodesCreated: number;
    heapDeltaMB: number | null;
}

/**
 * 对象池对比测试：每帧把上一帧的 N 个棋子节点全部回收，再生成 N 个新的（模拟大量合成 / 特效）。
 *  - new 模式：每次 new Node + 挂 3 个 Sprite，回收时 destroy()
 *  - pool 模式：从 ObjectPool 拿，回收时放回池子
 * 计时：每帧从 BEGIN_FRAME 到 END_FRAME 的 CPU 时间（包含逻辑、延迟销毁、渲染提交，不含 GPU）。
 */
export class PoolBench {
    private readonly root: Node;
    private readonly mode: 'pool' | 'new';
    private readonly perFrame: number;
    private readonly frames: number;
    private readonly warmup: number;
    private readonly pool: ObjectPool<Node>;
    private readonly names: string[];
    private alive: Node[] = [];
    private frameNo = 0;
    private t0 = 0;
    private samples: number[] = [];
    private createdNew = 0;
    private heap0: number | null = null;
    private done: (r: PoolBenchResult) => void;

    constructor(parent: Node, mode: 'pool' | 'new', perFrame: number, frames: number, done: (r: PoolBenchResult) => void) {
        this.root = makeNode('PoolBench', parent, 600, 800);
        this.mode = mode;
        this.perFrame = perFrame;
        this.frames = frames;
        this.warmup = 60;
        this.done = done;
        this.names = ['bake_1', 'bake_4', 'cream_3', 'cream_6', 'choco_2', 'choco_5', 'gen_oven'];
        this.pool = new ObjectPool<Node>(
            () => this.createItem(),
            (n) => {
                n.removeFromParent();
                n.active = false;
            },
            perFrame * 2,
        );
        director.on(Director.EVENT_BEGIN_FRAME, this.onBegin, this);
        director.on(Director.EVENT_END_FRAME, this.onEnd, this);
    }

    /** 和 BoardView 里的棋子节点结构一样：1 个节点 + 图标 + 角标 + 时钟 */
    private createItem(): Node {
        const n = makeNode('item', null, 80, 80);
        makeSprite(n, 'bake_1', 72, 72, { name: 'icon' });
        setPos(makeSprite(n, 'ic_energy', 24, 24, { name: 'badge' }).node, 26, 26);
        setPos(makeSprite(n, 'ic_clock', 28, 28, { name: 'clock' }).node, 24, -24);
        return n;
    }

    private heapMB(): number | null {
        const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        return m ? m.usedJSHeapSize / 1048576 : null;
    }

    private onBegin(): void {
        this.t0 = performance.now();
    }

    private onEnd(): void {
        const dt = performance.now() - this.t0;
        this.frameNo++;
        if (this.frameNo === this.warmup) this.heap0 = this.heapMB();
        if (this.frameNo > this.warmup) this.samples.push(dt);
        if (this.samples.length >= this.frames) this.finish();
    }

    /** Main.update 每帧调用 */
    update(): void {
        if (this.samples.length >= this.frames) return;
        for (const n of this.alive) {
            if (this.mode === 'pool') this.pool.put(n);
            else n.destroy();
        }
        this.alive = [];
        for (let i = 0; i < this.perFrame; i++) {
            let n: Node;
            if (this.mode === 'pool') {
                n = this.pool.get();
            } else {
                n = this.createItem();
                this.createdNew++;
            }
            n.getChildByName('icon')!.getComponent(Sprite)!.spriteFrame = Res.frame(this.names[i % this.names.length]);
            n.active = true;
            this.root.addChild(n);
            setPos(n, ((i * 37) % 600) - 300, ((i * 53) % 800) - 400);
            this.alive.push(n);
        }
    }

    private finish(): void {
        director.off(Director.EVENT_BEGIN_FRAME, this.onBegin, this);
        director.off(Director.EVENT_END_FRAME, this.onEnd, this);
        const s = [...this.samples].sort((a, b) => a - b);
        const avg = s.reduce((a, b) => a + b, 0) / s.length;
        const h1 = this.heapMB();
        const r: PoolBenchResult = {
            mode: this.mode,
            perFrame: this.perFrame,
            frames: s.length,
            avgMs: +avg.toFixed(2),
            p50Ms: +s[Math.floor(s.length * 0.5)].toFixed(2),
            p95Ms: +s[Math.floor(s.length * 0.95)].toFixed(2),
            maxMs: +s[s.length - 1].toFixed(2),
            nodesCreated: this.mode === 'pool' ? this.pool.created : this.createdNew,
            heapDeltaMB: h1 !== null && this.heap0 !== null ? +(h1 - this.heap0).toFixed(2) : null,
        };
        this.root.active = false;
        this.done(r);
    }
}
