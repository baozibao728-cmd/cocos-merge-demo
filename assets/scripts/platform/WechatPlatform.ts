import type { KVStorage } from '../logic/SaveSystem';
import { simulateAd } from './IPlatform';
import type { AdResult, IPlatform } from './IPlatform';

declare const wx: any;

/**
 * 微信小游戏版。
 * 存储用 wx.getStorageSync / setStorageSync（同步接口，和 localStorage 用法一致）。
 * 激励视频按微信官方 API 写：广告实例只创建一次反复用；onClose 里看 isEnded 判断有没有看完。
 * 注意：没有真实的广告位 ID（需要注册小游戏、开通流量主），AD_UNIT_ID 为空时走模拟广告。
 */
const AD_UNIT_ID = '';

export class WechatPlatform implements IPlatform {
    readonly name = 'wechat' as const;
    readonly adIsSimulated = !AD_UNIT_ID;
    private ad: any = null;

    readonly storage: KVStorage = {
        getItem: (k) => {
            const v = wx.getStorageSync(k);
            return typeof v === 'string' && v !== '' ? v : null;
        },
        setItem: (k, v) => wx.setStorageSync(k, v),
        removeItem: (k) => wx.removeStorageSync(k),
    };

    showRewardedVideo(_placement: string): Promise<AdResult> {
        if (!AD_UNIT_ID || !wx.createRewardedVideoAd) return simulateAd();
        if (!this.ad) this.ad = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
        const ad = this.ad;
        return new Promise<AdResult>((resolve) => {
            const onClose = (res: { isEnded?: boolean } | undefined) => {
                ad.offClose(onClose);
                // 基础库低于 2.1.0 时 res 是 undefined，按看完处理
                resolve(!res || res.isEnded ? 'completed' : 'skipped');
            };
            ad.onClose(onClose);
            ad.show().catch(() =>
                ad.load()
                    .then(() => ad.show())
                    .catch(() => {
                        ad.offClose(onClose);
                        resolve('error');
                    }),
            );
        });
    }

    /** 没有自己的后端，拿不到可信时间；只靠「防倒退」那一层 */
    async fetchServerTime(): Promise<number | null> {
        return null;
    }

    vibrate(): void {
        wx.vibrateShort?.({ type: 'light' });
    }
}
