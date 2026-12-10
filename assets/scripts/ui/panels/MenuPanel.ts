import { _decorator, Label, Node } from 'cc';
import { SAVE_VERSION, sampleV1Save } from '../../logic/SaveSystem';
import type { SaveData } from '../../logic/SaveSystem';
import { BasePanel, makePanelBox } from '../BasePanel';
import { addRedDot, COLORS, makeButton, makeLabel, mmss, setButtonEnabled, setPos } from '../../view/UI';
import { ConfirmPanel } from './ConfirmPanel';

const { ccclass } = _decorator;

/**
 * 菜单：每日免费体力（红点演示）+ 一组「面试演示用」的调试按钮：
 * 模拟离线、模拟往回拨时间、载入 v1 旧存档（演示存档迁移）、重置存档。
 */
@ccclass('MenuPanel')
export class MenuPanel extends BasePanel {
    private giftBtn!: Node;
    private info!: Label;
    private dotFn = (n: number) => {};

    protected build(): void {
        const box = makePanelBox(this, 600, 860, '菜单');
        const rows: [string, () => void, typeof COLORS.pink][] = [
            ['领取免费体力', () => this.claimGift(), COLORS.green],
            ['调试面板 开 / 关', () => this.ctx.toggleDebug(), COLORS.mint],
            ['模拟离线 2 小时', () => this.shiftSave(-2 * 3600 * 1000), COLORS.mint],
            ['模拟系统时间被往回拨', () => this.fakeRollback(), COLORS.mint],
            ['载入 v1 旧存档（迁移演示）', () => this.loadV1(), COLORS.mint],
            ['跳过新手引导', () => this.skipTutorial(), COLORS.mint],
            ['重置存档', () => this.reset(), COLORS.pinkDeep],
        ];
        rows.forEach(([text, fn, color], i) => {
            const b = makeButton(box, 460, 70, fn, { color, text, textSize: 26 });
            setPos(b, 0, 290 - i * 88);
            if (i === 0) this.giftBtn = b;
        });
        const dot = addRedDot(this.giftBtn, 220, 26);
        this.dotFn = (n) => (dot.active = n > 0);
        this.info = makeLabel(box, '', 18, COLORS.text, { w: 540, h: 60 });
        setPos(this.info.node, 0, -370);
    }

    onOpen(): void {
        this.ctx.logic.redDots.on('menu/gift', this.dotFn);
        this.refresh();
        this.schedule(this.refresh, 1);
    }

    onClose(): void {
        this.ctx.logic.redDots.off('menu/gift', this.dotFn);
        this.unschedule(this.refresh);
    }

    private refresh(): void {
        const logic = this.ctx.logic;
        const ready = logic.giftReady();
        const lb = this.giftBtn.getChildByName('text')!.getComponent(Label)!;
        lb.string = ready ? `领取免费体力 +${logic.cfg.raw.gift.energy}` : `免费体力 ${mmss(logic.giftReadyAt - logic.time.now())} 后可领`;
        setButtonEnabled(this.giftBtn, ready, COLORS.green);
        const t = logic.time;
        this.info.string =
            `平台：${this.ctx.platform.name}　存档版本：v${SAVE_VERSION}\n` +
            `服务器对时：${t.synced ? `已对时（本地差 ${Math.round(t.serverOffset / 1000)} 秒）` : '未对时（只靠防倒退）'}`;
    }

    private claimGift(): void {
        if (this.ctx.logic.claimGift()) this.ctx.toast(`体力 +${this.ctx.logic.cfg.raw.gift.energy}`);
        this.refresh();
    }

    /** 读出当前存档，把所有时间戳往前挪，再重新加载：效果等于「真的离线了这么久」 */
    private shiftSave(deltaMs: number): void {
        this.ctx.saveNow();
        const raw = this.ctx.save.load().data as SaveData;
        const sh = (v: number) => (v > 0 ? v + deltaMs : v);
        raw.lastSeen = sh(raw.lastSeen);
        raw.savedAt = sh(raw.savedAt);
        raw.energy.lastRegenAt = sh(raw.energy.lastRegenAt);
        raw.giftReadyAt = sh(raw.giftReadyAt);
        for (const row of raw.board) for (const p of row) if (p?.gen) p.gen.readyAt = sh(p.gen.readyAt);
        this.ctx.save.writeRaw(raw);
        this.ctx.reload();
    }

    /**
     * 模拟「上次玩的时候系统时间被拨快了 10 分钟，现在拨回来了」：
     * 把存档里所有时间戳往后挪 10 分钟（拨快时写进去的就是这些未来时间），再重新加载。
     * 预期：检测到时间倒退，体力在接下来 10 分钟里不涨。
     */
    private fakeRollback(): void {
        this.shiftSave(10 * 60 * 1000);
    }

    private loadV1(): void {
        this.ctx.ui.open(ConfirmPanel, {
            text: '用一份 v1 格式的旧存档覆盖当前进度，\n演示 v1 → v3 自动迁移。',
            onOk: () => {
                this.ctx.save.writeRaw(sampleV1Save(Date.now()));
                this.ctx.reload();
            },
        });
    }

    private skipTutorial(): void {
        this.ctx.logic.tutorial.skip();
        this.ctx.logic.bus.emit('tutorial', { step: this.ctx.logic.tutorial.step });
        this.ctx.logic.dirty = true;
        this.close();
    }

    private reset(): void {
        this.ctx.ui.open(ConfirmPanel, {
            text: '清空存档，从头开始？',
            onOk: () => {
                this.ctx.save.clear();
                this.ctx.reload();
            },
        });
    }
}
