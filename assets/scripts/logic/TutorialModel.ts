/**
 * 新手引导前 3 步：点生成器 → 合成 → 交订单。
 *
 * 引导只是一个「步骤编号」，游戏逻辑在做完对应动作时调用 notify()；
 * 如果正好是当前这一步要的动作，就进入下一步。显示层（手指、提示框）只听结果，不参与判断。
 * 步骤编号存进存档，引导做到一半退出，下次从这一步继续。
 */
export type TutorialAction = 'tap_generator' | 'merge' | 'deliver';

export const TUTORIAL_STEPS: readonly TutorialAction[] = ['tap_generator', 'merge', 'deliver'];

export class TutorialModel {
    step = 0;

    get done(): boolean {
        return this.step >= TUTORIAL_STEPS.length;
    }

    current(): TutorialAction | null {
        return this.done ? null : TUTORIAL_STEPS[this.step];
    }

    /** 返回 true 表示这次动作推进了引导 */
    notify(action: TutorialAction): boolean {
        if (this.current() !== action) return false;
        this.step++;
        return true;
    }

    skip(): void {
        this.step = TUTORIAL_STEPS.length;
    }
}
