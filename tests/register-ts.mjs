// 让 Node 直接跑 assets/scripts/logic 里的 .ts：
// Cocos 里的 import 不写扩展名（'./BoardModel'），Node 默认找不到，这里给相对路径补上 .ts。
import { registerHooks } from 'node:module';

registerHooks({
    resolve(specifier, context, nextResolve) {
        if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[cm]?[jt]s$/.test(specifier)) {
            try {
                return nextResolve(specifier + '.ts', context);
            } catch {
                /* 不是 ts 文件就按原样解析 */
            }
        }
        return nextResolve(specifier, context);
    },
});
