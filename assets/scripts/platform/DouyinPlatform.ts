import type { KVStorage } from '../logic/SaveSystem';
import { simulateAd } from './IPlatform';
import type { AdResult, IPlatform } from './IPlatform';

declare const tt: any;

/**
 * 抖音小游戏版：桩代码（stub）。接口和微信几乎一样，换成 tt.xxx。
 * 这个 Demo 没有打抖音包，这里的代码没有在抖音上运行验证过。
 */
const AD_UNIT_ID = '';

export class DouyinPlatform implements IPlatform {
    readonly name = 'douyin' as const;
    readonly adIsSimulated = !AD_UNIT_ID;
    private ad: any = null;

    readonly storage: KVStorage = {
        getItem: (k) => {
            const v = tt.getStorageSync(k);
            return typeof v === 'string' && v !== '' ? v : null;
        },
        setItem: (k, v) => tt.setStorageSync(k, v),
        removeItem: (k) => tt.removeStorageSync(k),
    };

    showRewardedVideo(_placement: string): Promise<AdResult> {
        if (!AD_UNIT_ID) return simulateAd();
        if (!this.ad) this.ad = tt.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
        const ad = this.ad;
        return new Promise<AdResult>((resolve) => {
            const onClose = (res: { isEnded?: boolean }) => {
                ad.offClose(onClose);
                resolve(res?.isEnded ? 'completed' : 'skipped');
            };
            ad.onClose(onClose);
            ad.show().catch(() => {
                ad.offClose(onClose);
                resolve('error');
            });
        });
    }

    async fetchServerTime(): Promise<number | null> {
        return null;
    }

    vibrate(): void {
        tt.vibrateShort?.({});
    }
}
