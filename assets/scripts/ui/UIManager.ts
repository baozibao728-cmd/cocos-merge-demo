import { BlockInputEvents, Node } from 'cc';
import type { GameContext } from '../view/Context';
import { COLORS, makeSprite, opacityOf } from '../view/UI';
import type { BasePanel } from './BasePanel';

type PanelClass<T extends BasePanel> = new () => T;

/**
 * 界面栈：打开一个弹窗就压栈，关闭就出栈，永远只有栈顶的弹窗能点。
 *
 * - 遮罩只有一个，永远放在栈顶弹窗的下面（BlockInputEvents 挡住下层的点击）。
 * - 弹窗第一次打开时创建，关闭后只是隐藏，下次打开直接复用（用内存换打开速度）。
 * - 关闭时自动解除它在事件总线上的所有订阅，避免「界面关了回调还在跑」。
 * 例子：菜单 → 点「重置存档」→ 弹确认框，这时栈里有 2 层；确认框关掉回到菜单。
 */
export class UIManager {
    private readonly root: Node;
    private readonly mask: Node;
    private readonly stack: BasePanel[] = [];
    private readonly cache = new Map<PanelClass<BasePanel>, BasePanel>();
    ctx!: GameContext;

    constructor(root: Node, width: number, height: number) {
        this.root = root;
        this.mask = makeSprite(root, 'ui_round', width + 40, height + 40, { color: COLORS.shade, sliced: true, name: 'mask' }).node;
        this.mask.addComponent(BlockInputEvents);
        this.mask.on(Node.EventType.TOUCH_END, () => {
            const top = this.top();
            if (top && top.closeOnMask) this.close(top);
        });
        this.mask.active = false;
    }

    open<T extends BasePanel>(cls: PanelClass<T>, data?: unknown): T {
        let panel = this.cache.get(cls) as T | undefined;
        if (!panel) {
            const node = new Node(cls.name);
            node.layer = this.root.layer;
            this.root.addChild(node);
            panel = node.addComponent(cls);
            panel.ensureBuilt(this.ctx);
            this.cache.set(cls, panel);
        }
        const i = this.stack.indexOf(panel);
        if (i >= 0) this.stack.splice(i, 1); // 已经开着：挪到栈顶
        this.stack.push(panel);
        panel.node.active = true;
        this.relayout();
        panel.onOpen(data);
        panel.playOpenAnim();
        return panel;
    }

    close(panel?: BasePanel): void {
        const p = panel ?? this.top();
        if (!p) return;
        const i = this.stack.indexOf(p);
        if (i < 0) return;
        this.stack.splice(i, 1);
        p.onClose();
        this.ctx.logic.bus.offTarget(p);
        p.node.active = false;
        this.relayout();
    }

    closeAll(): void {
        while (this.stack.length) this.close();
    }

    top(): BasePanel | null {
        return this.stack[this.stack.length - 1] ?? null;
    }

    get depth(): number {
        return this.stack.length;
    }

    /** 按栈的顺序排节点：遮罩插在栈顶弹窗的正下方 */
    private relayout(): void {
        let index = 0;
        for (const p of this.stack) {
            if (p === this.top()) {
                this.mask.setSiblingIndex(index++);
            }
            p.node.setSiblingIndex(index++);
        }
        this.mask.active = this.stack.length > 0;
        opacityOf(this.mask).opacity = 255;
    }
}
