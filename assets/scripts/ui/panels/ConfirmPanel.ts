import { _decorator, Label } from 'cc';
import { BasePanel, makePanelBox } from '../BasePanel';
import { COLORS, makeButton, makeLabel, setPos } from '../../view/UI';

const { ccclass } = _decorator;

/** 通用确认框。和菜单叠在一起时，界面栈里就有两层 */
@ccclass('ConfirmPanel')
export class ConfirmPanel extends BasePanel {
    private text!: Label;
    private onOk: () => void = () => {};

    protected build(): void {
        const box = makePanelBox(this, 520, 360, '确认');
        this.text = makeLabel(box, '', 26, COLORS.text, { w: 440, h: 120 });
        setPos(this.text.node, 0, 20);
        setPos(makeButton(box, 180, 64, () => this.close(), { color: COLORS.gray, text: '取消' }), -110, -110);
        setPos(makeButton(box, 180, 64, () => { this.close(); this.onOk(); }, { color: COLORS.pinkDeep, text: '确定' }), 110, -110);
    }

    onOpen(data?: unknown): void {
        const d = data as { text: string; onOk: () => void };
        this.text.string = d.text;
        this.onOk = d.onOk;
    }
}
