import type { KVStorage } from '../logic/SaveSystem';
import { simulateAd } from './IPlatform';
import type { AdResult, IPlatform } from './IPlatform';

/** 浏览器 / GitHub Pages 版 */
export class H5Platform implements IPlatform {
    readonly name = 'h5' as const;
    readonly adIsSimulated = true;

    readonly storage: KVStorage = {
        getItem: (k) => {
            try {
                return localStorage.getItem(k);
            } catch (e) {
                return null; // 有的浏览器隐私模式下 localStorage 会抛错
            }
        },
        setItem: (k, v) => localStorage.setItem(k, v),
        removeItem: (k) => localStorage.removeItem(k),
    };

    /** 网页没有广告 SDK，用 1.5 秒的假广告代替（界面上会写明「模拟广告」） */
    showRewardedVideo(_placement: string): Promise<AdResult> {
        return simulateAd();
    }

    /**
     * 读托管服务器（比如 GitHub Pages）响应头里的 Date，作为可信时间。
     * 同源请求可以读到所有响应头；no-store 防止拿到缓存里的旧时间。精度 1 秒，够用了。
     */
    async fetchServerTime(): Promise<number | null> {
        if (typeof fetch === 'undefined' || typeof location === 'undefined' || !/^https?:/.test(location.protocol)) return null;
        try {
            const t0 = Date.now();
            const res = await fetch(location.href, { method: 'HEAD', cache: 'no-store' });
            const date = res.headers.get('Date');
            if (!date) return null;
            const server = Date.parse(date);
            if (isNaN(server)) return null;
            return server + (Date.now() - t0) / 2; // 加上一半往返时间
        } catch (e) {
            return null;
        }
    }

    vibrate(): void {
        try {
            navigator.vibrate?.(15);
        } catch (e) {
            /* 不支持就算了 */
        }
    }
}
