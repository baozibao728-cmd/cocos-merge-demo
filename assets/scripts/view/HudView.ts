import { Label, Node, UITransform } from 'cc';
import type { GameContext } from './Context';
import { COLORS, makeButton, makeLabel, makeNode, makeSprite, mmss, setPos } from './UI';

/** 顶栏：等级 + 经验条、体力（带恢复倒计时）、金币、钻石。只订阅事件，不改数据 */
export class HudView {
    readonly root: Node;
    private readonly ctx: GameContext;
    private levelLabel!: Label;
    private xpFill!: Node;
    private energyLabel!: Label;
    private timerLabel!: Label;
    private coinLabel!: Label;
    private gemLabel!: Label;
    private readonly xpW = 84;

    constructor(ctx: GameContext, parent: Node) {
        this.ctx = ctx;
        this.root = makeNode('Hud', parent, 720, 110);
        this.build();
        const bus = ctx.logic.bus;
        bus.on('energy', () => this.refresh(), this);
        bus.on('wallet', () => this.refresh(), this);
        bus.on('xp', () => this.refresh(), this);
        this.refresh();
    }

    private pill(x: number, w: number, icon: string): { node: Node; label: Label } {
        const bg = makeSprite(this.root, 'ui_round', w, 54, { color: COLORS.cream, sliced: true, name: 'pill_' + icon }).node;
        setPos(bg, x, 0);
        setPos(makeSprite(bg, icon, 60, 60).node, -w / 2 + 14, 2);
        const label = makeLabel(bg, '0', 28, COLORS.text, { w: w - 80, h: 44, bold: true });
        setPos(label.node, icon === 'ic_energy' ? 4 : 16, 0);
        return { node: bg, label };
    }

    private build(): void {
        const star = makeSprite(this.root, 'ic_star', 76, 76).node;
        setPos(star, -300, 6);
        this.levelLabel = makeLabel(star, '1', 28, COLORS.brown, { w: 50, h: 40, bold: true });
        setPos(this.levelLabel.node, 0, -2);
        const bar = makeSprite(this.root, 'ui_bar', this.xpW + 6, 18, { color: COLORS.brown, sliced: true }).node;
        setPos(bar, -300, -40);
        this.xpFill = makeSprite(bar, 'ui_bar', this.xpW, 12, { color: COLORS.gold, sliced: true }).node;
        this.xpFill.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        setPos(this.xpFill, -this.xpW / 2, 0);

        const e = this.pill(-150, 172, 'ic_energy');
        this.energyLabel = e.label;
        const plus = makeButton(e.node, 40, 40, () => this.ctx.openEnergy(), { color: COLORS.green, text: '+', textSize: 30 });
        setPos(plus, 62, 0);
        this.timerLabel = makeLabel(this.root, '', 20, COLORS.white, { w: 160, h: 26, bold: true, outline: COLORS.pinkDeep });
        setPos(this.timerLabel.node, -150, -42);

        this.coinLabel = this.pill(46, 150, 'ic_coin').label;
        this.gemLabel = this.pill(232, 150, 'ic_gem').label;
    }

    /** 每秒调用一次：刷新体力倒计时 */
    refresh(): void {
        const logic = this.ctx.logic;
        const p = logic.player;
        const en = logic.energy;
        this.levelLabel.string = String(p.level);
        const from = p.xpForCurrent();
        const to = p.xpForNext();
        const ratio = Math.max(0, Math.min(1, (p.xp - from) / Math.max(1, to - from)));
        this.xpFill.getComponent(UITransform)!.width = Math.max(12, this.xpW * ratio);
        this.energyLabel.string = `${en.value}/${en.max}`;
        const ms = en.msToNext(logic.time.now());
        this.timerLabel.string = ms > 0 ? `+1 ${mmss(ms)}` : '体力已满';
        this.coinLabel.string = String(p.coins);
        this.gemLabel.string = String(p.gems);
    }
}
