import { _decorator, Label, Node } from 'cc';
import { BasePanel, makePanelBox } from '../BasePanel';
import { COLORS, makeButton, makeLabel, makeSprite, setButtonEnabled, setPos } from '../../view/UI';

const { ccclass } = _decorator;

/** 体力不足：看激励视频换体力。广告通过平台层调用，H5 / 没有广告位时是模拟广告 */
@ccclass('EnergyPanel')
export class EnergyPanel extends BasePanel {
    private btn!: Node;
    private status!: Label;
    private playing = false;

    protected build(): void {
        const box = makePanelBox(this, 560, 440, '补充体力');
        setPos(makeSprite(box, 'ic_energy', 130, 130).node, 0, 60);
        const n = this.ctx.logic.cfg.raw.energy.adReward;
        setPos(makeLabel(box, `看一段视频，获得 ${n} 体力`, 28, COLORS.text, { w: 480, h: 40, bold: true }).node, 0, -40);
        this.status = makeLabel(box, '', 20, COLORS.pinkDeep, { w: 480, h: 30 });
        setPos(this.status.node, 0, -80);
        this.btn = makeButton(box, 280, 72, () => this.watch(), { color: COLORS.green, text: '看视频', textSize: 30 });
        setPos(this.btn, 0, -150);
    }

    onOpen(): void {
        this.playing = false;
        setButtonEnabled(this.btn, true, COLORS.green);
        this.status.string = this.ctx.platform.adIsSimulated ? '（演示版：没有真实广告，播放 1.5 秒模拟广告）' : '';
    }

    private async watch(): Promise<void> {
        if (this.playing) return;
        this.playing = true;
        setButtonEnabled(this.btn, false, COLORS.green);
        this.status.string = '广告播放中……';
        const r = await this.ctx.platform.showRewardedVideo('energy');
        this.playing = false;
        if (!this.node.isValid) return;
        if (r === 'completed') {
            this.ctx.logic.rewardAdEnergy();
            this.ctx.toast(`体力 +${this.ctx.logic.cfg.raw.energy.adReward}`);
            this.close();
        } else {
            this.ctx.toast(r === 'skipped' ? '没看完，没有奖励' : '广告加载失败，稍后再试');
            setButtonEnabled(this.btn, true, COLORS.green);
            this.status.string = '';
        }
    }
}
