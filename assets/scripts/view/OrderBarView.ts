import { Label, Node, Sprite, tween, Vec3 } from 'cc';
import { OrderModel } from '../logic/OrderModel';
import type { GameContext } from './Context';
import { Res } from './Res';
import { addRedDot, COLORS, makeButton, makeLabel, makeNode, makeSprite, setButtonEnabled, setPos } from './UI';

interface Card {
    root: Node;
    portrait: Sprite;
    needs: { icon: Sprite; check: Node }[];
    reward: Label;
    button: Node;
    dot: Node;
}

/** 顶部 3 个顾客的订单卡片。棋盘一有变化就重新检查「凑齐了没有」 */
export class OrderBarView {
    readonly root: Node;
    private readonly ctx: GameContext;
    private readonly cards: Card[] = [];

    constructor(ctx: GameContext, parent: Node) {
        this.ctx = ctx;
        this.root = makeNode('Orders', parent, 720, 240);
        for (let i = 0; i < OrderModel.SLOT_COUNT; i++) this.cards.push(this.buildCard(i));

        const bus = ctx.logic.bus;
        const refresh = () => this.refresh();
        bus.on('orders', (e) => {
            if (e.reason === 'new') this.popCard(e.slot);
            this.refresh();
        }, this);
        // 棋盘变了，订单的「凑齐」状态可能变
        bus.on('drop', refresh, this);
        bus.on('produce', refresh, this);
        bus.on('removed', refresh, this);
        bus.on('placed', refresh, this);
        for (let i = 0; i < this.cards.length; i++) {
            const dot = this.cards[i].dot;
            ctx.logic.redDots.on(`orders/${i}`, (n) => (dot.active = n > 0));
        }
        this.refresh();
    }

    private buildCard(slot: number): Card {
        const root = makeNode('card' + slot, this.root, 214, 150);
        setPos(root, (slot - 1) * 234, -30);
        const portrait = makeSprite(root, 'cus_bunny', 112, 112, { name: 'portrait' });
        setPos(portrait.node, 0, 104);
        makeSprite(root, 'ui_round', 214, 150, { color: COLORS.cream, sliced: true, name: 'bg' });
        const needs: Card['needs'] = [];
        for (let i = 0; i < 2; i++) {
            const icon = makeSprite(root, 'bake_1', 66, 66, { name: 'need' + i });
            const check = makeSprite(icon.node, 'ui_check', 28, 28, { name: 'check' }).node;
            setPos(check, 24, -22);
            needs.push({ icon, check });
        }
        const coin = makeSprite(root, 'ic_coin', 30, 30).node;
        setPos(coin, -70, -18);
        const reward = makeLabel(root, '', 22, COLORS.text, { w: 140, h: 30, align: 'left', bold: true });
        setPos(reward.node, 18, -18);
        const button = makeButton(root, 150, 42, () => this.deliver(slot), { color: COLORS.green, text: '交付', textSize: 24 });
        setPos(button, 0, -52);
        const dot = addRedDot(root, 98, 66);
        return { root, portrait, needs, reward, button, dot };
    }

    private deliver(slot: number): void {
        if (!this.ctx.logic.deliver(slot)) this.ctx.toast('东西还没凑齐');
    }

    private popCard(slot: number): void {
        const n = this.cards[slot].root;
        n.setScale(0.2, 0.2, 1);
        tween(n).delay(0.3).to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    refresh(): void {
        const logic = this.ctx.logic;
        this.cards.forEach((card, slot) => {
            const order = logic.orders.slots[slot];
            card.root.active = !!order;
            if (!order) return;
            card.portrait.spriteFrame = Res.frame(order.customer);
            // 一个需求居中，两个需求左右排
            const n = order.needs.length;
            const have = new Map<string, number>();
            card.needs.forEach((nd, i) => {
                nd.icon.node.active = i < n;
                if (i >= n) return;
                const id = order.needs[i];
                nd.icon.spriteFrame = Res.frame(id);
                setPos(nd.icon.node, n === 1 ? 0 : (i - 0.5) * 76, 30);
                const used = have.get(id) ?? 0;
                nd.check.active = logic.board.findAll(id).length > used;
                have.set(id, used + 1);
            });
            card.reward.string = `+${order.coins}  经验+${order.xp}`;
            setButtonEnabled(card.button, !!logic.canDeliver(slot), COLORS.green);
        });
    }

    cardNode(slot: number): Node | null {
        return this.cards[slot]?.root ?? null;
    }

    deliverButton(slot: number): Node | null {
        return this.cards[slot]?.button ?? null;
    }
}
