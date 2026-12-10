import { DouyinPlatform } from './DouyinPlatform';
import { H5Platform } from './H5Platform';
import type { IPlatform } from './IPlatform';
import { WechatPlatform } from './WechatPlatform';

declare const wx: any;
declare const tt: any;

/** 启动时判断运行在哪个平台。先判断 tt：抖音环境里有时也挂了一个兼容的 wx 对象 */
export function createPlatform(): IPlatform {
    if (typeof tt !== 'undefined' && tt && tt.getStorageSync) return new DouyinPlatform();
    if (typeof wx !== 'undefined' && wx && wx.getStorageSync) return new WechatPlatform();
    return new H5Platform();
}
