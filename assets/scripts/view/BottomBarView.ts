import { Label, Node, Sprite } from 'cc';
import type { Cell } from '../logic/types';
import { InventoryPanel } from '../ui/panels/InventoryPanel';
import { MenuPanel } from '../ui/panels/MenuPanel';
import type { GameContext } from './Context';
import { Res } from './Res';
import { addRedDot, COLORS, makeButton, makeLabel, makeNode, makeSprite, mmss, setPos } from './UI';

/** 底栏：左边背包（也是拖拽收纳的目标），中间选中物品的信息和操作，右边菜单 */
export class BottomBarView {
    readonly root: Node;
    readonly bag: Node;
    private readonly ctx: GameContext;
    private bagLabel!: Label;
    private icon!: Sprite;
    private nameLabel!: Label;
    private descLabel!: Label;
    private btnSell!: Node;
    private btnStore!: Node;
    private btnSpeed!: Node;
    private cell: Cell | null = null;

    constructor(ctx: GameContext, parent: Node) {
        this.ctx = ctx;
        this.root = makeNode('BottomBar', parent, 720, 140);

        // 背包
        this.bag = makeButton(this.root, 116, 116, () => ctx.ui.open(InventoryPanel), {
            color: COLORS.cream, icon: 'ic_bag', iconSize: 84, name: 'bag',
        });
        setPos(this.bag, -290, 6);
        this.bagLabel = makeLabel(this.bag, '0/4', 22, COLORS.white, { w: 90, h: 28, bold: true, outline: COLORS.pinkDeep });
        setPos(this.bagLabel.node, 0, -50);

        // 信息栏
        const info = makeSprite(this.root, 'ui_round', 430, 128, { color: COLORS.cream, sliced: true, name: 'info' }).node;
        setPos(info, 6, 6);
        this.icon = makeSprite(info, 'bake_1', 92, 92, { name: 'icon' });
        setPos(this.icon.node, -160, 0);
        this.nameLabel = makeLabel(info, '', 26, COLORS.text, { w: 290, h: 34, align: 'left', bold: true });
        setPos(this.nameLabel.node, 50, 38);
        this.descLabel = makeLabel(info, '', 20, COLORS.text, { w: 290, h: 28, align: 'left' });
        setPos(this.descLabel.node, 50, 6);
        this.btnSell = makeButton(info, 96, 40, () => this.sell(), { color: COLORS.gold, text: '出售', textSize: 20 });
        setPos(this.btnSell, -46, -38);
        this.btnStore = makeButton(info, 96, 40, () => this.store(), { color: COLORS.mint, text: '收纳', textSize: 20 });
        setPos(this.btnStore, 58, -38);
        this.btnSpeed = makeButton(info, 110, 40, () => this.speed(), { color: COLORS.pink, text: '加速', textSize: 20 });
        setPos(this.btnSpeed, 168, -38);

        // 菜单（红点：子节点有任何一个亮就亮）
        const menu = makeButton(this.root, 104, 104, () => ctx.ui.open(MenuPanel), { color: COLORS.cream, icon: 'ic_gear', iconSize: 92, name: 'menu' });
        setPos(menu, 292, 6);
        const dot = addRedDot(menu, 38, 38);
        ctx.logic.redDots.on('menu', (n) => (dot.active = n > 0));

        ctx.logic.bus.on('inventory', () => this.refreshBag(), this);
        this.refreshBag();
        this.show(null);
    }

    refreshBag(): void {
        const inv = this.ctx.logic.inventory;
        this.bagLabel.string = `${inv.items.length}/${inv.slots}`;
    }

    /** 棋盘选中变化时调用；生成器冷却中每秒也调用一次刷新倒计时 */
    show(cell: Cell | null): void {
        this.cell = cell;
        const logic = this.ctx.logic;
        const p = cell ? logic.board.get(cell) : null;
        this.btnSell.active = this.btnStore.active = this.btnSpeed.active = false;
        if (!p) {
            this.icon.node.active = false;
            this.nameLabel.string = '欢迎来到云朵甜品店';
            this.descLabel.string = '点生成器做甜品，两个相同的拖到一起合成';
            return;
        }
        const def = logic.cfg.item(p.id);
        this.icon.node.active = true;
        this.icon.spriteFrame = Res.frame(p.id);
        this.btnStore.active = true;
        if (def.isGenerator) {
            const st = logic.genStatus(p)!;
            this.nameLabel.string = def.name;
            if (st.cooldownMs > 0) {
                this.descLabel.string = `冷却中 ${mmss(st.cooldownMs)}`;
                this.btnSpeed.active = true;
                const lb = this.btnSpeed.getChildByName('text')!.getComponent(Label)!;
                lb.string = `加速 钻石${logic.cfg.generator(p.id)!.speedUpGems}`;
            } else {
                this.descLabel.string = `还能做 ${st.charges}/${st.capacity} 次 · 点一下消耗 1 体力`;
            }
            return;
        }
        this.nameLabel.string = `Lv.${def.level} ${def.name}`;
        this.descLabel.string = def.next ? `两个合成：${logic.cfg.item(def.next).name}` : '已经是最高级！';
        this.btnSell.active = true;
        this.btnSell.getChildByName('text')!.getComponent(Label)!.string = `卖 ${def.sellPrice}`;
    }

    tick(): void {
        if (this.cell) {
            const p = this.ctx.logic.board.get(this.cell);
            if (p && p.gen) this.show(this.cell);
        }
    }

    private sell(): void {
        if (this.cell) this.ctx.logic.sell(this.cell);
    }

    private store(): void {
        if (this.cell) this.ctx.logic.store(this.cell);
    }

    private speed(): void {
        if (this.cell && this.ctx.logic.speedUp(this.cell)) this.show(this.cell);
    }
}
