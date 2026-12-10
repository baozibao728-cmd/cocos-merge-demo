import { director, Director, Label, Node } from 'cc';
import { COLORS, makeLabel, makeSprite, setPos } from './UI';

/** 屏幕上的调试信息：FPS、DrawCall、节点数 */
export class DebugPanel {
    readonly node: Node;
    private readonly label: Label;
    private frames = 0;
    private time = 0;
    /** 上一帧画完时记录的 DrawCall（在 AFTER_DRAW 里取，才是完整一帧的数字） */
    lastDrawCalls = 0;
    extra = '';

    constructor(parent: Node, x: number, y: number) {
        this.node = makeSprite(parent, 'ui_round', 250, 108, { color: COLORS.shade, sliced: true, name: 'Debug' }).node;
        setPos(this.node, x, y);
        this.label = makeLabel(this.node, '', 20, COLORS.white, { w: 230, h: 96, align: 'left' });
        director.on(Director.EVENT_AFTER_DRAW, this.onAfterDraw, this);
    }

    private onAfterDraw(): void {
        this.lastDrawCalls = director.root!.device.numDrawCalls;
    }

    destroy(): void {
        director.off(Director.EVENT_AFTER_DRAW, this.onAfterDraw, this);
    }

    static countNodes(n: Node | null): number {
        if (!n) return 0;
        let c = 1;
        for (const ch of n.children) c += DebugPanel.countNodes(ch);
        return c;
    }

    update(dt: number): void {
        this.frames++;
        this.time += dt;
        if (this.time < 0.5 || !this.node.active) return;
        const fps = this.frames / this.time;
        this.frames = 0;
        this.time = 0;
        const nodes = DebugPanel.countNodes(director.getScene());
        this.label.string = `FPS ${fps.toFixed(0)}\nDrawCall ${this.lastDrawCalls}\n节点 ${nodes}${this.extra ? '\n' + this.extra : ''}`;
    }
}
