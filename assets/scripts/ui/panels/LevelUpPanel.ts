import { _decorator, Label } from 'cc';
import { BasePanel, makePanelBox } from '../BasePanel';
import { COLORS, makeButton, makeLabel, makeSprite, setPos } from '../../view/UI';

const { ccclass } = _decorator;

@ccclass('LevelUpPanel')
export class LevelUpPanel extends BasePanel {
    private title!: Label;
    private gems!: Label;
    private energy!: Label;

    protected build(): void {
        this.closeOnMask = false;
        const box = makePanelBox(this, 540, 460, '升级啦');
        const star = makeSprite(box, 'ic_star', 150, 150).node;
        setPos(star, 0, 70);
        this.title = makeLabel(star, '2', 54, COLORS.brown, { w: 100, h: 70, bold: true });
        setPos(makeSprite(box, 'ic_gem', 56, 56).node, -120, -50);
        this.gems = makeLabel(box, '', 30, COLORS.text, { w: 110, h: 40, align: 'left', bold: true });
        setPos(this.gems.node, -30, -50);
        setPos(makeSprite(box, 'ic_energy', 56, 56).node, 60, -50);
        this.energy = makeLabel(box, '', 30, COLORS.text, { w: 110, h: 40, align: 'left', bold: true });
        setPos(this.energy.node, 150, -50);
        setPos(makeButton(box, 240, 70, () => this.close(), { color: COLORS.green, text: '领取', textSize: 30 }), 0, -150);
    }

    onOpen(data?: unknown): void {
        const d = data as { level: number; gems: number; energy: number };
        this.title.string = String(d.level);
        this.gems.string = `+${d.gems}`;
        this.energy.string = `+${d.energy}`;
    }
}
