import { EventTouch, Node, Sprite, tween, UITransform, Vec2, Vec3 } from 'cc';
import { ObjectPool } from '../logic/ObjectPool';
import type { Cell, Piece } from '../logic/types';
import type { GameContext } from './Context';
import { Res } from './Res';
import { COLORS, makeNode, makeSprite, opacityOf, setPos } from './UI';

/**
 * 棋盘显示层：把 BoardModel 的二维数组画出来，并处理拖拽。
 *
 * 分 5 层（从下到上）：格子底板 → 选中框 → 棋子 → 拖拽中的棋子 → 特效。
 * 格子底板 63 个全是同一张图，排在一起只要 1 次 DrawCall；
 * 棋子用图集时也是同一张大图，可以继续合批（见 README 的 DrawCall 对比）。
 *
 * 触摸只在 root 上注册一个监听（事件委托），而不是给 63 个棋子各注册一个：
 * 按下时根据坐标算出是哪一格，再去数据层查这一格有什么。
 */
export class BoardView {
    readonly root: Node;
    readonly cell: number;
    private readonly ctx: GameContext;
    private readonly rows: number;
    private readonly cols: number;
    private readonly tiles: Node;
    private readonly frameLayer: Node;
    private readonly items: Node;
    private readonly dragLayer: Node;
    private readonly fx: Node;
    private readonly selectFrame: Node;
    private readonly hintFrame: Node;

    /** uid → 节点 */
    private readonly views = new Map<number, Node>();
    readonly itemPool: ObjectPool<Node>;
    readonly fxPool: ObjectPool<Node>;

    selected: Cell | null = null;
    onSelect: (cell: Cell | null) => void = () => {};

    private drag: { cell: Cell; node: Node; start: Vec3; moved: boolean } | null = null;

    constructor(ctx: GameContext, parent: Node, cellSize: number) {
        this.ctx = ctx;
        this.cell = cellSize;
        this.rows = ctx.logic.board.rows;
        this.cols = ctx.logic.board.cols;
        const w = this.cols * cellSize;
        const h = this.rows * cellSize;

        this.root = makeNode('Board', parent, w, h);
        // 棋盘外框：粉色奶油边
        makeSprite(this.root, 'ui_round', w + 28, h + 28, { color: COLORS.pink, sliced: true, name: 'frameOuter' });
        makeSprite(this.root, 'ui_round', w + 12, h + 12, { color: COLORS.pinkLight, sliced: true, name: 'frameInner' });

        this.tiles = makeNode('tiles', this.root, w, h);
        this.frameLayer = makeNode('frames', this.root, w, h);
        this.items = makeNode('items', this.root, w, h);
        this.dragLayer = makeNode('drag', this.root, w, h);
        this.fx = makeNode('fx', this.root, w, h);

        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const t = makeSprite(this.tiles, 'ui_tile', cellSize - 4, cellSize - 4, {
                    color: (r + c) % 2 ? COLORS.tileB : COLORS.tileA,
                    name: `tile_${r}_${c}`,
                });
                t.node.setPosition(this.cellToLocal({ r, c }));
            }
        }
        this.selectFrame = makeSprite(this.frameLayer, 'ui_frame', cellSize, cellSize, { color: COLORS.gold, sliced: true }).node;
        this.selectFrame.active = false;
        this.hintFrame = makeSprite(this.frameLayer, 'ui_frame', cellSize, cellSize, { color: COLORS.green, sliced: true }).node;
        this.hintFrame.active = false;

        // 棋子节点池：放回时藏起来、恢复缩放和透明度
        this.itemPool = new ObjectPool<Node>(
            () => this.createItemNode(),
            (n) => {
                n.removeFromParent();
                n.active = false;
                n.setScale(1, 1, 1);
                opacityOf(n).opacity = 255;
                tween(n).stop();
            },
            128,
        );
        this.itemPool.prewarm(40);
        // 合成时飞出的小星星
        this.fxPool = new ObjectPool<Node>(
            () => {
                const n = makeSprite(null, 'ic_sparkle', 30, 30).node;
                opacityOf(n);
                return n;
            },
            (n) => {
                n.removeFromParent();
                tween(n).stop();
                tween(opacityOf(n)).stop();
            },
            64,
        );

        this.root.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.root.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.root.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.root.on(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);

        const bus = ctx.logic.bus;
        bus.on('produce', (e) => this.animateProduce(e.from, e.to, e.piece), this);
        bus.on('removed', (e) => this.animateRemoved(e.uids, e.reason, e.slot), this);
        bus.on('placed', (e) => this.animatePlaced(e.cell, e.piece), this);
        bus.on('genState', (e) => {
            const n = this.views.get(e.piece.uid);
            if (n) this.updateBadges(n, e.piece);
            if (this.selected) this.onSelect(this.selected);
        }, this);
    }

    // ================= 坐标换算 =================

    cellToLocal(cell: Cell): Vec3 {
        return new Vec3((cell.c - (this.cols - 1) / 2) * this.cell, ((this.rows - 1) / 2 - cell.r) * this.cell, 0);
    }

    localToCell(x: number, y: number): Cell | null {
        const c = Math.floor(x / this.cell + this.cols / 2);
        const r = Math.floor(this.rows / 2 - y / this.cell);
        return r >= 0 && r < this.rows && c >= 0 && c < this.cols ? { r, c } : null;
    }

    cellWorldPos(cell: Cell): Vec3 {
        return this.items.getComponent(UITransform)!.convertToWorldSpaceAR(this.cellToLocal(cell));
    }

    private toLocal(uiLoc: Vec2): Vec3 {
        return this.root.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(uiLoc.x, uiLoc.y, 0));
    }

    // ================= 棋子节点 =================

    private createItemNode(): Node {
        const s = this.cell;
        const n = makeNode('item', null, s, s);
        makeSprite(n, 'bake_1', s * 0.9, s * 0.9, { name: 'icon' });
        const badge = makeSprite(n, 'ic_energy', s * 0.3, s * 0.3, { name: 'badge' }).node;
        setPos(badge, s * 0.32, s * 0.32);
        const clock = makeSprite(n, 'ic_clock', s * 0.36, s * 0.36, { name: 'clock' }).node;
        setPos(clock, s * 0.3, -s * 0.3);
        opacityOf(n);
        n.active = false;
        return n;
    }

    private viewFor(piece: Piece): Node {
        const n = this.itemPool.get();
        n.getChildByName('icon')!.getComponent(Sprite)!.spriteFrame = Res.frame(piece.id);
        this.updateBadges(n, piece);
        n.active = true;
        this.items.addChild(n);
        this.views.set(piece.uid, n);
        return n;
    }

    private recycle(uid: number): void {
        const n = this.views.get(uid);
        if (!n) return;
        this.views.delete(uid);
        if (!this.itemPool.put(n)) n.destroy(); // 池子满了才真的销毁
    }

    private updateBadges(n: Node, piece: Piece): void {
        const isGen = !!piece.gen;
        const cooling = isGen && piece.gen!.charges <= 0;
        n.getChildByName('badge')!.active = isGen && !cooling;
        n.getChildByName('clock')!.active = cooling;
        n.getChildByName('icon')!.getComponent(Sprite)!.color = cooling ? COLORS.gray : COLORS.white;
    }

    /** 整盘重画（开局 / 读档） */
    rebuild(): void {
        for (const uid of Array.from(this.views.keys())) this.recycle(uid);
        this.ctx.logic.board.forEach((p, cell) => this.viewFor(p).setPosition(this.cellToLocal(cell)));
        this.select(null);
    }

    nodeCount(): number {
        return this.views.size;
    }

    // ================= 选中 =================

    select(cell: Cell | null): void {
        this.selected = cell && this.ctx.logic.board.get(cell) ? cell : null;
        this.selectFrame.active = !!this.selected;
        if (this.selected) this.selectFrame.setPosition(this.cellToLocal(this.selected));
        this.onSelect(this.selected);
    }

    // ================= 触摸 =================

    private onTouchStart(e: EventTouch): void {
        const local = this.toLocal(e.getUILocation());
        const cell = this.localToCell(local.x, local.y);
        const piece = cell ? this.ctx.logic.board.get(cell) : null;
        if (!cell || !piece) return;
        const node = this.views.get(piece.uid);
        if (!node) return;
        this.drag = { cell, node, start: local, moved: false };
    }

    private onTouchMove(e: EventTouch): void {
        const d = this.drag;
        if (!d) return;
        const local = this.toLocal(e.getUILocation());
        if (!d.moved && Vec3.distance(local, d.start) < 12) return; // 小于 12 像素算点击
        if (!d.moved) {
            d.moved = true;
            d.node.setParent(this.dragLayer); // 拖起来的放到最上层，不被别的棋子挡住
            tween(d.node).to(0.08, { scale: new Vec3(1.15, 1.15, 1) }).start();
            this.select(d.cell);
        }
        d.node.setPosition(local.x, local.y + this.cell * 0.15, 0);
        // 拖到能合成的格子上，绿框提示
        const target = this.localToCell(local.x, local.y);
        const a = this.ctx.logic.board.get(d.cell);
        const b = target ? this.ctx.logic.board.get(target) : null;
        const canMerge = !!(a && b && target && (target.r !== d.cell.r || target.c !== d.cell.c) && this.ctx.logic.cfg.canMerge(a.id, b.id));
        this.hintFrame.active = canMerge;
        if (canMerge) this.hintFrame.setPosition(this.cellToLocal(target!));
    }

    private onTouchEnd(e: EventTouch): void {
        const d = this.drag;
        this.drag = null;
        this.hintFrame.active = false;
        if (!d) return;
        if (!d.moved) {
            this.onTap(d.cell);
            return;
        }
        d.node.setParent(this.items);
        tween(d.node).to(0.08, { scale: new Vec3(1, 1, 1) }).start();

        // 拖进背包按钮 = 收纳
        const loc = e.getUILocation();
        const bag = this.ctx.bagNode;
        if (bag && bag.getComponent(UITransform)!.getBoundingBoxToWorld().contains(loc)) {
            if (this.ctx.logic.store(d.cell)) return;
        }

        const local = this.toLocal(loc);
        const target = this.localToCell(local.x, local.y);
        const logic = this.ctx.logic;
        const a = logic.board.get(d.cell)!;
        const b = target ? logic.board.get(target) : null;
        const res = logic.drop(d.cell, target);
        switch (res.kind) {
            case 'move':
                this.moveTo(d.node, res.to);
                this.select(res.to);
                break;
            case 'swap': {
                this.moveTo(d.node, res.to);
                const other = b ? this.views.get(b.uid) : null;
                if (other) this.moveTo(other, res.from);
                this.select(res.to);
                break;
            }
            case 'merge':
                this.recycle(a.uid);
                if (b) this.recycle(b.uid);
                this.animateMerge(res.to, res.result);
                this.select(res.to);
                this.ctx.platform.vibrate();
                break;
            case 'bounce':
                this.moveTo(d.node, res.from);
                if (res.reason === 'max_level') this.ctx.toast('已经是最高级了');
                break;
        }
    }

    private onTap(cell: Cell): void {
        const logic = this.ctx.logic;
        const piece = logic.board.get(cell);
        this.select(cell);
        if (!piece || !logic.cfg.isGenerator(piece.id)) {
            const n = piece ? this.views.get(piece.uid) : null;
            if (n) tween(n).to(0.06, { scale: new Vec3(1.1, 0.92, 1) }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
            return;
        }
        const r = logic.tapGenerator(cell);
        if (!('reason' in r)) return;
        if (r.reason === 'no_energy') this.ctx.openEnergy();
        else if (r.reason === 'board_full') this.ctx.toast('棋盘满了，先合成或卖掉一些');
        else if (r.reason === 'cooling') this.ctx.toast('生成器在冷却，可以用钻石加速');
    }

    // ================= 动画 =================

    private moveTo(n: Node, cell: Cell): void {
        tween(n).stop();
        tween(n).to(0.12, { position: this.cellToLocal(cell), scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
    }

    private animateMerge(cell: Cell, piece: Piece): void {
        const n = this.viewFor(piece);
        const p = this.cellToLocal(cell);
        n.setPosition(p);
        n.setScale(0.6, 0.6, 1);
        tween(n)
            .to(0.12, { scale: new Vec3(1.25, 1.25, 1) }, { easing: 'quadOut' })
            .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
            .start();
        for (let i = 0; i < 6; i++) {
            const s = this.fxPool.get();
            this.fx.addChild(s);
            s.setPosition(p);
            s.setScale(1, 1, 1);
            const op = opacityOf(s);
            op.opacity = 255;
            const ang = (Math.PI * 2 * i) / 6;
            const to = new Vec3(p.x + Math.cos(ang) * this.cell * 0.7, p.y + Math.sin(ang) * this.cell * 0.7, 0);
            tween(s).to(0.35, { position: to, scale: new Vec3(0.4, 0.4, 1) }, { easing: 'quadOut' }).start();
            tween(op).delay(0.15).to(0.2, { opacity: 0 }).call(() => { if (!this.fxPool.put(s)) s.destroy(); }).start();
        }
    }

    private animateProduce(from: Cell, to: Cell, piece: Piece): void {
        const n = this.viewFor(piece);
        const a = this.cellToLocal(from);
        const b = this.cellToLocal(to);
        n.setPosition(a);
        n.setScale(0.3, 0.3, 1);
        const mid = new Vec3((a.x + b.x) / 2, Math.max(a.y, b.y) + this.cell * 0.6, 0);
        tween(n)
            .to(0.12, { position: mid, scale: new Vec3(0.8, 0.8, 1) }, { easing: 'quadOut' })
            .to(0.12, { position: b, scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
            .start();
        const gen = this.ctx.logic.board.get(from);
        const gn = gen ? this.views.get(gen.uid) : null;
        if (gn) tween(gn).to(0.06, { scale: new Vec3(1.12, 0.9, 1) }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
    }

    private animateRemoved(uids: number[], reason: 'deliver' | 'sell' | 'store', slot?: number): void {
        let target: Node | null = null;
        if (reason === 'deliver' && slot !== undefined) target = this.ctx.orderCardNode(slot);
        if (reason === 'store') target = this.ctx.bagNode;
        const itemsT = this.items.getComponent(UITransform)!;
        for (const uid of uids) {
            const n = this.views.get(uid);
            if (!n) continue;
            this.views.delete(uid);
            n.setParent(this.fx);
            tween(n).stop();
            const done = () => { if (!this.itemPool.put(n)) n.destroy(); };
            if (target) {
                const to = itemsT.convertToNodeSpaceAR(target.getWorldPosition(new Vec3()));
                tween(n).to(0.35, { position: to, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' }).call(done).start();
            } else {
                tween(n).to(0.2, { scale: new Vec3(0.1, 0.1, 1) }).call(done).start();
            }
        }
        this.select(null);
    }

    private animatePlaced(cell: Cell, piece: Piece): void {
        const n = this.viewFor(piece);
        const bag = this.ctx.bagNode;
        const to = this.cellToLocal(cell);
        if (bag) n.setPosition(this.items.getComponent(UITransform)!.convertToNodeSpaceAR(bag.getWorldPosition(new Vec3())));
        else n.setPosition(to);
        n.setScale(0.5, 0.5, 1);
        tween(n).to(0.3, { position: to, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
    }

    /** 新手引导要知道某一格在屏幕上的位置 */
    nodeOf(cell: Cell): Node | null {
        const p = this.ctx.logic.board.get(cell);
        return p ? this.views.get(p.uid) ?? null : null;
    }
}
