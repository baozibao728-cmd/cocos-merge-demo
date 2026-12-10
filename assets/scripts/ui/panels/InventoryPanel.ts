import { _decorator, Label, Node, Sprite } from 'cc';
import { BasePanel, makePanelBox } from '../BasePanel';
import { Res } from '../../view/Res';
import { COLORS, makeButton, makeLabel, makeSprite, setButtonEnabled, setPos } from '../../view/UI';

const { ccclass } = _decorator;

/** 仓库：点格子里的东西放回棋盘；可以花金币扩容 */
@ccclass('InventoryPanel')
export class InventoryPanel extends BasePanel {
    private slots: { bg: Sprite; icon: Sprite }[] = [];
    private expand!: Node;
    private tip!: Label;

    protected build(): void {
        const max = this.ctx.logic.inventory.maxSlots;
        const box = makePanelBox(this, 600, 560, '仓库');
        this.tip = makeLabel(box, '', 22, COLORS.text, { w: 520, h: 30 });
        setPos(this.tip.node, 0, 180);
        for (let i = 0; i < max; i++) {
            const x = ((i % 4) - 1.5) * 128;
            const y = 80 - Math.floor(i / 4) * 136;
            const bg = makeSprite(box, 'ui_round', 116, 116, { color: COLORS.creamDark, sliced: true, name: 'slot' + i });
            setPos(bg.node, x, y);
            bg.node.on(Node.EventType.TOUCH_END, () => this.take(i));
            const icon = makeSprite(bg.node, 'bake_1', 96, 96, { name: 'icon' });
            this.slots.push({ bg, icon });
        }
        this.expand = makeButton(box, 300, 64, () => this.ctx.logic.buySlot(), { color: COLORS.gold, text: '扩容', textSize: 26 });
        setPos(this.expand, 0, -200);
    }

    onOpen(): void {
        this.ctx.logic.bus.on('inventory', () => this.refresh(), this);
        this.refresh();
    }

    private take(i: number): void {
        if (this.ctx.logic.retrieve(i) && this.ctx.logic.inventory.items.length === 0) this.close();
    }

    private refresh(): void {
        const inv = this.ctx.logic.inventory;
        this.tip.string = inv.items.length ? '点一下，放回棋盘' : '把棋子拖到左下角的包上，就能收进来';
        this.slots.forEach((s, i) => {
            const item = inv.items[i];
            s.bg.node.active = true;
            s.bg.color = i < inv.slots ? COLORS.creamDark : COLORS.gray;
            s.icon.node.active = !!item;
            if (item) s.icon.spriteFrame = Res.frame(item.id);
        });
        const price = inv.nextSlotPrice();
        this.expand.active = price > 0;
        if (price > 0) {
            this.expand.getChildByName('text')!.getComponent(Label)!.string = `扩容 +1 格（${price} 金币）`;
            setButtonEnabled(this.expand, this.ctx.logic.player.coins >= price, COLORS.gold);
        }
    }
}
