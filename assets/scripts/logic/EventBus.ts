/**
 * 事件总线：各系统之间不直接互相调用，而是「广播 + 订阅」。
 *
 * 例子：体力变了 → EnergyModel 不需要知道 UI 存在，只要 emit('energy')；
 *       顶栏、体力弹窗、新手引导谁关心谁订阅。
 *
 * 用泛型 E 约束「事件名 → 参数类型」，emit 时参数写错 TypeScript 会直接报红。
 * target 参数用来批量取消订阅：界面关闭时 offTarget(this)，避免界面销毁了回调还在（内存泄漏 / 报错）。
 */
type Handler<T> = (payload: T) => void;

interface Listener {
    fn: Handler<any>;
    target: object | null;
}

export class EventBus<E extends object> {
    private map = new Map<keyof E, Listener[]>();

    on<K extends keyof E>(name: K, fn: Handler<E[K]>, target: object | null = null): void {
        let list = this.map.get(name);
        if (!list) {
            list = [];
            this.map.set(name, list);
        }
        list.push({ fn, target });
    }

    off<K extends keyof E>(name: K, fn: Handler<E[K]>): void {
        const list = this.map.get(name);
        if (!list) return;
        const i = list.findIndex((l) => l.fn === fn);
        if (i >= 0) list.splice(i, 1);
    }

    /** 取消某个对象注册过的所有监听 */
    offTarget(target: object): void {
        for (const [name, list] of this.map) {
            this.map.set(name, list.filter((l) => l.target !== target));
        }
    }

    emit<K extends keyof E>(name: K, payload: E[K]): void {
        const list = this.map.get(name);
        if (!list) return;
        // 复制一份再遍历：回调里如果 off 了自己，不会打乱正在遍历的数组
        for (const l of list.slice()) l.fn.call(l.target, payload);
    }

    listenerCount(name?: keyof E): number {
        if (name !== undefined) return this.map.get(name)?.length ?? 0;
        let n = 0;
        for (const list of this.map.values()) n += list.length;
        return n;
    }
}
