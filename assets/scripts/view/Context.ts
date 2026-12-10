import type { Node } from 'cc';
import type { GameLogic } from '../logic/GameLogic';
import type { SaveSystem } from '../logic/SaveSystem';
import type { IPlatform } from '../platform/IPlatform';
import type { UIManager } from '../ui/UIManager';

/** 各个界面共用的东西，由 Main 创建后传进去（依赖注入，避免到处用全局单例） */
export interface GameContext {
    logic: GameLogic;
    platform: IPlatform;
    save: SaveSystem;
    ui: UIManager;
    /** 界面最上层：飞行动画、引导手指、提示放这里 */
    topLayer: Node;
    /** 可见区域大小（竖屏宽 720，高度随手机变化） */
    width: number;
    height: number;
    /** 存一次档 */
    saveNow(): void;
    /** 重新加载场景（调试：载入旧存档、模拟离线后用） */
    reload(): void;
    toggleDebug(): void;
    /** 背包按钮在世界坐标里的范围（拖进去 = 收纳） */
    bagNode: Node | null;
    orderCardNode(slot: number): Node | null;
    toast(text: string): void;
    openEnergy(): void;
}
