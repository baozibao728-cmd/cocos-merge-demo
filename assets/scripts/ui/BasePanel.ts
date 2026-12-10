import { _decorator, Component, tween, Vec3 } from 'cc';
import type { Node } from 'cc';
import type { GameContext } from '../view/Context';
import { COLORS, makeButton, makeLabel, makeSprite, setPos } from '../view/UI';

const { ccclass } = _decorator;

/**
 * 所有弹窗的基类。生命周期：
 *   build()    第一次打开时调用一次，搭节点（之后缓存复用，不重复创建）
 *   onOpen()   每次打开时调用，刷新数据、订阅事件
 *   onClose()  每次关闭时调用（UIManager 会自动 bus.offTarget(this)，订阅不会泄漏）
 */
@ccclass('BasePanel')
export class BasePanel extends Component {
    ctx!: GameContext;
    /** 点遮罩是否关闭 */
    closeOnMask = true;
    private built = false;

    ensureBuilt(ctx: GameContext): void {
        if (this.built) return;
        this.ctx = ctx;
        this.build();
        this.built = true;
    }

    protected build(): void {}

    onOpen(_data?: unknown): void {}

    onClose(): void {}

    close(): void {
        this.ctx.ui.close(this);
    }

    playOpenAnim(): void {
        this.node.setScale(0.85, 0.85, 1);
        tween(this.node).to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }
}


/** 弹窗通用外框：奶油色底板 + 标题 + 右上角关闭按钮。返回底板节点 */
export function makePanelBox(panel: BasePanel, w: number, h: number, title: string): Node {
    const box = makeSprite(panel.node, 'ui_round', w, h, { color: COLORS.cream, sliced: true, name: 'box' }).node;
    const head = makeSprite(box, 'ui_round', w - 40, 64, { color: COLORS.pink, sliced: true, name: 'head' }).node;
    setPos(head, 0, h / 2 - 20);
    makeLabel(head, title, 32, COLORS.white, { w: w - 140, h: 50, bold: true });
    const x = makeButton(box, 56, 56, () => panel.close(), { color: COLORS.pinkDeep, text: '×', textSize: 36, name: 'close' });
    setPos(x, w / 2 - 22, h / 2 - 18);
    return box;
}
