import type { ItemConfig } from './ItemConfig';
import type { Cell, DropResult, GenState, Piece, PieceSave } from './types';

/**
 * 棋盘数据层：一个 rows × cols 的二维数组，格子里要么是 null（空），要么是一个棋子。
 *
 * 这里只管「数据怎么变」，完全不知道节点、精灵、动画长什么样。
 * 显示层（BoardView）调用 drop() 拿到结果，再决定播什么动画。
 * 好处：规则可以在 Node 里直接单测；换一套表现（比如做成 3D）这里一行不用改。
 */
export class BoardModel {
    readonly rows: number;
    readonly cols: number;
    private readonly cfg: ItemConfig;
    private grid: (Piece | null)[][];
    private nextUid = 1;

    constructor(rows: number, cols: number, cfg: ItemConfig) {
        this.rows = rows;
        this.cols = cols;
        this.cfg = cfg;
        this.grid = [];
        for (let r = 0; r < rows; r++) this.grid.push(new Array<Piece | null>(cols).fill(null));
    }

    inBounds(cell: Cell): boolean {
        return cell.r >= 0 && cell.r < this.rows && cell.c >= 0 && cell.c < this.cols;
    }

    get(cell: Cell): Piece | null {
        return this.inBounds(cell) ? this.grid[cell.r][cell.c] : null;
    }

    /** 新建一个棋子（分配 uid），不放到棋盘上 */
    create(id: string, gen?: GenState): Piece {
        const p: Piece = { uid: this.nextUid++, id };
        if (gen) p.gen = { charges: gen.charges, readyAt: gen.readyAt };
        return p;
    }

    /** 把棋子放到格子上（格子必须是空的） */
    put(cell: Cell, piece: Piece): void {
        if (!this.inBounds(cell)) throw new Error(`越界 ${cell.r},${cell.c}`);
        if (this.grid[cell.r][cell.c]) throw new Error(`格子 ${cell.r},${cell.c} 不是空的`);
        this.grid[cell.r][cell.c] = piece;
    }

    remove(cell: Cell): Piece | null {
        const p = this.get(cell);
        if (p) this.grid[cell.r][cell.c] = null;
        return p;
    }

    clear(): void {
        for (const row of this.grid) row.fill(null);
    }

    forEach(fn: (piece: Piece, cell: Cell) => void): void {
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const p = this.grid[r][c];
                if (p) fn(p, { r, c });
            }
        }
    }

    /** 找出所有放着某个物品的格子（按从上到下、从左到右的顺序） */
    findAll(id: string): Cell[] {
        const out: Cell[] = [];
        this.forEach((p, cell) => {
            if (p.id === id) out.push(cell);
        });
        return out;
    }

    findByUid(uid: number): Cell | null {
        let found: Cell | null = null;
        this.forEach((p, cell) => {
            if (p.uid === uid) found = cell;
        });
        return found;
    }

    emptyCount(): number {
        let n = 0;
        for (const row of this.grid) for (const p of row) if (!p) n++;
        return n;
    }

    /**
     * 找离 origin 最近的空格（生成器出物品、从仓库取物品时用）。
     * 只有 63 格，直接全部算一遍距离取最小，比写 BFS 简单，也足够快。
     */
    findEmptyNear(origin: Cell): Cell | null {
        let best: Cell | null = null;
        let bestD = Infinity;
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                if (this.grid[r][c]) continue;
                const d = (r - origin.r) ** 2 + (c - origin.c) ** 2;
                if (d < bestD) {
                    bestD = d;
                    best = { r, c };
                }
            }
        }
        return best;
    }

    /**
     * 拖拽的核心规则：把 from 格的棋子放到 to 格。
     * - to 是空格 → 移动
     * - to 上是同一种物品且没满级 → 合成，结果放在 to
     * - 同一种但已经满级 → 弹回
     * - 别的物品 → 交换
     * - 拖出棋盘 / 放回原地 → 弹回
     */
    drop(from: Cell, to: Cell | null): DropResult {
        const a = this.get(from);
        if (!a) return { kind: 'bounce', from, reason: 'empty' };
        if (!to || !this.inBounds(to)) return { kind: 'bounce', from, reason: 'outside' };
        if (to.r === from.r && to.c === from.c) return { kind: 'bounce', from, reason: 'same_cell' };

        const b = this.get(to);
        if (!b) {
            this.grid[to.r][to.c] = a;
            this.grid[from.r][from.c] = null;
            return { kind: 'move', from, to };
        }
        if (this.cfg.canMerge(a.id, b.id)) {
            const next = this.cfg.item(a.id).next as string;
            const result = this.create(next);
            this.grid[from.r][from.c] = null;
            this.grid[to.r][to.c] = result;
            return { kind: 'merge', from, to, result };
        }
        if (a.id === b.id && !this.cfg.isGenerator(a.id)) {
            return { kind: 'bounce', from, reason: 'max_level' };
        }
        this.grid[to.r][to.c] = a;
        this.grid[from.r][from.c] = b;
        return { kind: 'swap', from, to };
    }

    // ---------------- 存档 ----------------

    toSave(): (PieceSave | null)[][] {
        return this.grid.map((row) =>
            row.map((p) => (p ? (p.gen ? { id: p.id, gen: { ...p.gen } } : { id: p.id }) : null)),
        );
    }

    /** 读档：未知 id 直接丢掉（配置表删了某个物品时，旧存档不至于崩） */
    loadSave(cells: (PieceSave | null)[][]): void {
        this.clear();
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const s = cells[r]?.[c];
                if (s && this.cfg.has(s.id)) this.grid[r][c] = this.create(s.id, s.gen);
            }
        }
    }
}
