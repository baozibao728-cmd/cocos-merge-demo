import type { KVStorage } from '../logic/SaveSystem';

/**
 * 平台适配层：游戏代码只认这个接口，不直接写 wx.xxx / tt.xxx / localStorage。
 * 换平台只需要换一个实现类，游戏逻辑一行不改。
 */
export type AdResult = 'completed' | 'skipped' | 'error';

export interface IPlatform {
    readonly name: 'h5' | 'wechat' | 'douyin';
    /** 本地存储（存档用） */
    readonly storage: KVStorage;
    /** 激励视频：看完返回 completed，中途关掉返回 skipped，拉不到广告返回 error */
    showRewardedVideo(placement: string): Promise<AdResult>;
    /** 取服务器时间（毫秒），拿不到返回 null。防改系统时间用 */
    fetchServerTime(): Promise<number | null>;
    /** 轻微震动反馈 */
    vibrate(): void;
    /** 广告是不是模拟的（没有真实广告位 ID 时） */
    readonly adIsSimulated: boolean;
}

/** 没有真实广告时，用这个延时模拟「看完广告」 */
export function simulateAd(ms = 1500): Promise<AdResult> {
    return new Promise((resolve) => setTimeout(() => resolve('completed'), ms));
}
