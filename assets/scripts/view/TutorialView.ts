import { Label, Node, tween, UITransform, Vec3 } from 'cc';
import type { BoardView } from './BoardView';
import type { GameContext } from './Context';
import type { OrderBarView } from './OrderBarView';
import { COLORS, makeLabel, makeNode, makeSprite, setPos } from './UI';

/**
 * 新手引导的「表现」：手指 + 提示气泡。判断走到第几步是 TutorialModel 的事，
 * 这里只根据当前步骤把手指放到目标上。这是「弱引导」：不挡住其他操作，玩家乱点也不会卡死。
 */
export class TutorialView {
    private readonly ctx: GameContext;
    private readonly board: BoardView;
    private readonly orders: OrderBarView;
    private readonly root: Node;
    private readonly hand: Node;
    private readonly bubble: Node;
    private readonly text: Label;
    private key = '';

    constructor(ctx: GameContext, parent: Node, board: BoardView, orders: OrderBarView) {
        this.ctx = ctx;
        this.board = board;
        this.orders = orders;
        this.root = makeNode('Tutorial', parent, 0, 0);
        this.bubble = makeSprite(this.root, 'ui_round', 520, 76, { color: COLORS.cream, sliced: true, name: 'bubble' }).node;
        this.text = makeLabel(this.bubble, '', 26, COLORS.text, { w: 490, h: 60, bold: true });
        this.hand = makeSprite(this.root, 'ic_hand', 96, 96, { name: 'hand' }).node;
        const bus = ctx.logic.bus;
        const r = () => this.refresh();
        bus.on('tutorial', r, this);
        bus.on('drop', r, this);
        bus.on('produce', r, this);
        bus.on('removed', r, this);
        bus.on('placed', r, this);
        this.refresh();
    }

    private toLocal(world: Vec3): Vec3 {
        return this.root.getComponent(UITransform)!.convertToNodeSpaceAR(world);
    }

    refresh(): void {
        const logic = this.ctx.logic;
        const step = logic.tutorial.current();
        let from: Vec3 | null = null;
        let to: Vec3 | null = null;
        let tip = '';
        if (step === 'tap_generator') {
            const cell = logic.board.findAll('gen_oven')[0];
            if (cell) from = this.toLocal(this.board.cellWorldPos(cell));
            tip = '① 点一下小烤箱，做出麦穗（消耗 1 体力）';
        } else if (step === 'merge') {
            const cells = logic.board.findAll('bake_1');
            if (cells.length >= 2) {
                from = this.toLocal(this.board.cellWorldPos(cells[0]));
                to = this.toLocal(this.board.cellWorldPos(cells[1]));
            }
            tip = '② 把一个麦穗拖到另一个上，合成面粉';
        } else if (step === 'deliver') {
            const btn = this.orders.deliverButton(0);
            if (btn && logic.canDeliver(0)) from = this.toLocal(btn.getWorldPosition(new Vec3()));
            tip = '③ 面粉做好了，点「交付」卖给小兔';
        }
        this.root.active = !!step && !!from;
        if (!step || !from) return;

        const key = `${step}:${Math.round(from.x)},${Math.round(from.y)}:${to ? Math.round(to.x) + ',' + Math.round(to.y) : ''}`;
        if (key === this.key) return; // 目标没变，不打断正在播的动画
        this.key = key;
        this.text.string = tip;
        // 气泡固定在订单和棋盘之间的空隙里，不挡棋子
        setPos(this.bubble, 0, this.ctx.height / 2 - 392);

        // 手指的指尖在图片上方，往下挪一点让指尖对准目标
        const off = new Vec3(14, -46, 0);
        const a = from.clone().add(off);
        tween(this.hand).stop();
        this.hand.setPosition(a);
        if (to) {
            const b = to.clone().add(off);
            tween(this.hand)
                .repeatForever(tween<Node>().set({ position: a }).delay(0.2).to(0.8, { position: b }, { easing: 'quadInOut' }).delay(0.3))
                .start();
        } else {
            const down = a.clone().add(new Vec3(0, -14, 0));
            tween(this.hand)
                .repeatForever(tween<Node>().to(0.3, { position: down }).to(0.3, { position: a }))
                .start();
        }
    }
}
