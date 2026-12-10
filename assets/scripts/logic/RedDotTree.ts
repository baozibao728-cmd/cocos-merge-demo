/**
 * 红点树：用路径表示红点的层级，比如 "menu/gift" 是 "menu" 的子节点。
 * 子节点有红点，父节点自动亮；所有子节点都灭了，父节点才灭。
 *
 * 每个节点存两个数：self（自己被设置的数量）和 total（自己 + 所有子孙）。
 * set() 只改一个叶子，然后把差值一路往上加到根，路上每个变化的节点都通知一下 UI。
 * 这样 UI 只需要 on('menu', ...) 订阅按钮对应的路径，不用关心下面有多少个子红点。
 */
interface DotNode {
    self: number;
    total: number;
    parent: string | null;
}

type DotListener = (count: number) => void;

export class RedDotTree {
    private nodes = new Map<string, DotNode>();
    private listeners = new Map<string, DotListener[]>();

    private ensure(path: string): DotNode {
        let n = this.nodes.get(path);
        if (n) return n;
        const i = path.lastIndexOf('/');
        const parent = i > 0 ? path.slice(0, i) : null;
        if (parent) this.ensure(parent);
        n = { self: 0, total: 0, parent };
        this.nodes.set(path, n);
        return n;
    }

    set(path: string, value: number | boolean): void {
        const count = typeof value === 'boolean' ? (value ? 1 : 0) : Math.max(0, value);
        const n = this.ensure(path);
        const delta = count - n.self;
        if (delta === 0) return;
        n.self = count;
        let p: string | null = path;
        while (p) {
            const node = this.nodes.get(p) as DotNode;
            node.total += delta;
            this.notify(p, node.total);
            p = node.parent;
        }
    }

    get(path: string): number {
        return this.nodes.get(path)?.total ?? 0;
    }

    on(path: string, fn: DotListener): void {
        const list = this.listeners.get(path) ?? [];
        list.push(fn);
        this.listeners.set(path, list);
        fn(this.get(path)); // 订阅时立刻同步一次当前状态
    }

    off(path: string, fn: DotListener): void {
        const list = this.listeners.get(path);
        if (list) this.listeners.set(path, list.filter((f) => f !== fn));
    }

    private notify(path: string, count: number): void {
        for (const fn of this.listeners.get(path) ?? []) fn(count);
    }
}
