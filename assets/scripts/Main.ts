import {
    _decorator, Component, director, Director, dynamicAtlasManager, game, Game, JsonAsset, Label, Node, profiler,
    ResolutionPolicy, resources, screen, Sprite, tween, UITransform, view,
} from 'cc';
import type { SpriteFrame } from 'cc';
import { PoolBench } from './bench/PoolBench';
import type { PoolBenchResult } from './bench/PoolBench';
import { GameLogic } from './logic/GameLogic';
import { ItemConfig } from './logic/ItemConfig';
import { Random } from './logic/Random';
import { SAVE_VERSION, SaveSystem } from './logic/SaveSystem';
import type { LoadResult } from './logic/SaveSystem';
import { TimeService } from './logic/TimeService';
import type { GameConfigRaw } from './logic/types';
import { createPlatform } from './platform/PlatformFactory';
import type { IPlatform } from './platform/IPlatform';
import { EnergyPanel } from './ui/panels/EnergyPanel';
import { LevelUpPanel } from './ui/panels/LevelUpPanel';
import { UIManager } from './ui/UIManager';
import { BoardView } from './view/BoardView';
import { BottomBarView } from './view/BottomBarView';
import type { GameContext } from './view/Context';
import { DebugPanel } from './view/DebugPanel';
import { HudView } from './view/HudView';
import { OrderBarView } from './view/OrderBarView';
import { Res } from './view/Res';
import type { TexMode } from './view/Res';
import { TutorialView } from './view/TutorialView';
import { COLORS, makeLabel, makeNode, makeSprite, opacityOf, setPos } from './view/UI';

const { ccclass } = _decorator;

const DESIGN_W = 720;
const DESIGN_H = 1280;
const SAVE_KEY = 'cloud_dessert_save';

/** 网址参数：?bench=dc&tex=single&dyn=0 / ?bench=pool&mode=new / ?debug=1 */
function query(): Record<string, string> {
    const out: Record<string, string> = {};
    if (typeof location === 'undefined' || !location.search) return out;
    for (const kv of location.search.slice(1).split('&')) {
        const [k, v] = kv.split('=');
        if (k) out[decodeURIComponent(k)] = decodeURIComponent(v ?? '');
    }
    return out;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
    return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/**
 * 入口：挂在场景的 Canvas 上。负责「组装」：
 * 读配置 → 读存档（自动迁移）→ 对时 → 补算离线 → 搭界面 → 每秒 tick + 自动存档。
 * 各系统之间通过 GameContext 和事件总线连接，Main 本身不写玩法规则。
 */
@ccclass('Main')
export class Main extends Component {
    private q: Record<string, string> = {};
    private platform!: IPlatform;
    private save!: SaveSystem;
    private logic!: GameLogic;
    private ctx!: GameContext;
    private hud!: HudView;
    private orders!: OrderBarView;
    private board!: BoardView;
    private bottom!: BottomBarView;
    private debug!: DebugPanel;
    private toastNode!: Node;
    private toastLabel!: Label;
    private poolBench: PoolBench | null = null;
    private ready = false;
    private reloading = false;

    async start(): Promise<void> {
        this.q = query();
        this.setupResolution();
        const tex: TexMode = this.q.tex === 'single' ? 'single' : 'atlas';
        // 动态合图：引擎在运行时把小图拼进一张大纹理。DrawCall 对比时用 dyn=0/1 明确控制，避免干扰结论
        if (this.q.dyn === '0' || this.q.dyn === '1') dynamicAtlasManager.enabled = this.q.dyn === '1';
        console.log(`[Main] tex=${tex} dynamicAtlas=${dynamicAtlasManager.enabled}`);

        const cfgAsset = await new Promise<JsonAsset>((resolve, reject) =>
            resources.load('config/game_config', JsonAsset, (err, a) => (err ? reject(err) : resolve(a))),
        );
        await Res.load(tex);
        const bg = await Res.loadBg();

        const cfg = new ItemConfig(cfgAsset.json as GameConfigRaw);
        this.platform = createPlatform();
        this.save = new SaveSystem(this.platform.storage, SAVE_KEY);
        const bench = this.q.bench ?? '';
        const loaded: LoadResult = bench ? { data: null, from: null, error: null, usedBackup: false } : this.save.load();

        // 先对时、再补算离线：顺序反了，被拨快的本地时间就会先把体力算满
        const time = new TimeService();
        time.init(loaded.data?.lastSeen ?? 0);
        const server = bench ? null : await withTimeout(this.platform.fetchServerTime(), 1500, null);
        if (server !== null) time.syncServer(server);

        const logic = (this.logic = new GameLogic(cfg, time, new Random(Date.now() >>> 0)));
        let offline: ReturnType<GameLogic['settleOffline']> | null = null;
        if (bench) logic.fillForBench();
        else if (loaded.data) {
            logic.loadSave(loaded.data);
            offline = logic.settleOffline(loaded.data.lastSeen);
        } else logic.newGame();

        this.buildScene(bg);
        this.ready = true;
        // 自动化测试脚本（tools/cdp.mjs）通过它读游戏状态
        (globalThis as unknown as { __GAME__: object }).__GAME__ = { logic, main: this };

        // 读档结果提示
        if (loaded.error) this.toast(loaded.usedBackup ? '存档损坏，已用备份恢复' : '存档读不出来，已重新开始');
        if (loaded.from !== null && loaded.from < SAVE_VERSION) this.toast(`旧存档 v${loaded.from} 已自动升级到 v${SAVE_VERSION}`);
        if (offline) {
            if (offline.rollback) this.toast('检测到系统时间被往回调，体力暂停恢复');
            else if (offline.energyGained > 0) this.toast(`离线 ${Math.round(offline.offlineMs / 60000)} 分钟，体力 +${offline.energyGained}`);
        }
        if (!bench) {
            this.saveNow();
            this.schedule(this.tickSecond, 1);
            game.on(Game.EVENT_HIDE, this.onHide, this);
            game.on(Game.EVENT_SHOW, this.onShow, this);
        }
        if (bench === 'dc') this.runDrawCallBench();
        if (bench === 'pool') this.runPoolBench();
        if (this.q.stats === '1') profiler.showStats();
    }

    /** 竖屏：比 9:16 更瘦的屏幕固定宽度，更胖的（平板、电脑）固定高度，保证 720×1280 的内容都能看到 */
    private setupResolution(): void {
        const ws = screen.windowSize;
        const policy = ws.width / ws.height < DESIGN_W / DESIGN_H ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.FIXED_HEIGHT;
        view.setDesignResolutionSize(DESIGN_W, DESIGN_H, policy);
    }

    private buildScene(bgFrame: SpriteFrame): void {
        const vs = view.getVisibleSize();
        const W = vs.width;
        const H = vs.height;
        const top = H / 2;
        const bottom = -H / 2;
        const canvas = this.node;
        canvas.getComponent(UITransform)!.setContentSize(W, H);

        // 背景：按「铺满」缩放
        const bgNode = makeNode('Background', canvas, DESIGN_W, DESIGN_H);
        const bgSprite = bgNode.addComponent(Sprite);
        bgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        bgSprite.spriteFrame = bgFrame;
        bgNode.getComponent(UITransform)!.setContentSize(DESIGN_W, DESIGN_H);
        const s = Math.max(W / DESIGN_W, H / DESIGN_H);
        bgNode.setScale(s, s, 1);

        const gameLayer = makeNode('Game', canvas, W, H);
        const guideLayer = makeNode('Guide', canvas, W, H); // 引导在弹窗下面：弹窗打开时手指不会盖住按钮
        const uiLayer = makeNode('UI', canvas, W, H);
        const topLayer = makeNode('Top', canvas, W, H);

        const ui = new UIManager(uiLayer, W, H);
        const self = this;
        const ctx: GameContext = (this.ctx = {
            logic: this.logic,
            platform: this.platform,
            save: this.save,
            ui,
            topLayer,
            width: W,
            height: H,
            saveNow: () => self.saveNow(),
            reload: () => self.reload(),
            toggleDebug: () => (self.debug.node.active = !self.debug.node.active),
            bagNode: null,
            orderCardNode: (slot) => self.orders.cardNode(slot),
            toast: (t) => self.toast(t),
            openEnergy: () => ui.open(EnergyPanel),
        });
        ui.ctx = ctx;

        // 订单在棋盘前面创建：棋子飞向订单时画在订单上面
        this.orders = new OrderBarView(ctx, gameLayer);
        setPos(this.orders.root, 0, top - 234);

        const boardTop = top - 352;
        const boardBottom = bottom + 152;
        const rows = this.logic.board.rows;
        const cols = this.logic.board.cols;
        const cell = Math.floor(Math.min(92, (boardTop - boardBottom - 28) / rows, (DESIGN_W - 48) / cols));
        this.board = new BoardView(ctx, gameLayer, cell);
        setPos(this.board.root, 0, (boardTop + boardBottom) / 2);

        this.hud = new HudView(ctx, gameLayer);
        setPos(this.hud.root, 0, top - 56);
        this.bottom = new BottomBarView(ctx, gameLayer);
        setPos(this.bottom.root, 0, bottom + 84);
        ctx.bagNode = this.bottom.bag;
        this.board.onSelect = (c) => this.bottom.show(c);
        this.board.rebuild();

        new TutorialView(ctx, guideLayer, this.board, this.orders);

        // 提示条
        this.toastNode = makeSprite(topLayer, 'ui_round', 560, 64, { color: COLORS.shade, sliced: true, name: 'Toast' }).node;
        setPos(this.toastNode, 0, top - 430);
        this.toastLabel = makeLabel(this.toastNode, '', 24, COLORS.white, { w: 530, h: 56, bold: true });
        this.toastNode.active = false;

        this.debug = new DebugPanel(topLayer, -W / 2 + 135, top - 190);
        this.debug.node.active = this.q.debug === '1' || this.q.bench === 'pool';
        this.debug.extra = this.q.bench ? `tex=${Res.mode} dyn=${dynamicAtlasManager.enabled ? 1 : 0}` : '';

        this.logic.bus.on('levelUp', (e) => ui.open(LevelUpPanel, e), this);
        this.logic.bus.on('toast', (e) => this.toast(e.text), this);
    }

    private toastQueue: string[] = [];

    toast(text: string): void {
        if (!this.toastNode) return;
        this.toastQueue.push(text);
        if (this.toastQueue.length === 1) this.showNextToast();
    }

    private showNextToast(): void {
        const text = this.toastQueue[0];
        if (text === undefined) return;
        const n = this.toastNode;
        this.toastLabel.string = text;
        n.active = true;
        const op = opacityOf(n);
        op.opacity = 0;
        tween(op).stop();
        tween(op)
            .to(0.15, { opacity: 255 })
            .delay(1.6)
            .to(0.25, { opacity: 0 })
            .call(() => {
                n.active = false;
                this.toastQueue.shift();
                this.showNextToast();
            })
            .start();
    }

    private tickSecond(): void {
        this.logic.tick();
        this.hud.refresh();
        this.bottom.tick();
        if (this.logic.dirty) this.saveNow(); // 最多每秒存一次，不是每个操作都写
    }

    saveNow(): void {
        if (!this.ready || this.reloading || this.q.bench) return;
        this.save.save(this.logic.toSave());
        this.logic.dirty = false;
    }

    private onHide(): void {
        this.saveNow(); // 切后台 / 关小游戏前一定存一次
    }

    private async onShow(): Promise<void> {
        // 回到前台重新对时：防止玩家切出去改了系统时间再回来
        const server = await withTimeout(this.platform.fetchServerTime(), 1500, null);
        if (server !== null) this.logic.time.syncServer(server);
        if (this.logic.time.rollbackDetected) this.toast('检测到系统时间被往回调，体力暂停恢复');
        this.tickSecond();
    }

    reload(): void {
        this.reloading = true;
        director.loadScene('main');
    }

    update(dt: number): void {
        if (!this.ready) return;
        this.debug.update(dt);
        this.poolBench?.update();
    }

    onDestroy(): void {
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        this.debug?.destroy();
    }

    // ================= 性能测试 =================

    private report(result: object): void {
        const text = JSON.stringify(result);
        console.log('[BENCH] ' + text);
        (globalThis as unknown as { __BENCH__: object }).__BENCH__ = result;
        const lb = makeLabel(this.ctx.topLayer, '测试完成\n' + text.replace(/,/g, ',\n'), 22, COLORS.white, {
            w: 640, h: 520, outline: COLORS.brown, name: 'BenchResult',
        });
        setPos(lb.node, 0, 0);
    }

    /** DrawCall：先测整个界面，再隐藏其他层只测棋盘。每次采 60 帧 */
    private runDrawCallBench(): void {
        const sample = (frames: number): Promise<number[]> =>
            new Promise((resolve) => {
                const out: number[] = [];
                let skip = 30;
                const fn = () => {
                    if (skip-- > 0) return;
                    out.push(director.root!.device.numDrawCalls);
                    if (out.length >= frames) {
                        director.off(Director.EVENT_AFTER_DRAW, fn);
                        resolve(out);
                    }
                };
                director.on(Director.EVENT_AFTER_DRAW, fn);
            });
        const stat = (a: number[]) => ({ min: Math.min(...a), max: Math.max(...a), avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) });
        (async () => {
            await new Promise((r) => setTimeout(r, 1500)); // 等入场动画播完
            const full = stat(await sample(60));
            const canvas = this.node;
            for (const name of ['Background']) canvas.getChildByName(name)!.active = false;
            this.hud.root.active = this.orders.root.active = this.bottom.root.active = false;
            const boardOnly = stat(await sample(60));
            this.report({
                bench: 'drawcall', tex: Res.mode, dynamicAtlas: dynamicAtlasManager.enabled,
                boardItems: this.board.nodeCount(), fullScreen: full, boardOnly,
                nodes: DebugPanel.countNodes(director.getScene()),
            });
        })();
    }

    private runPoolBench(): void {
        const mode = this.q.mode === 'new' ? 'new' : 'pool';
        const n = parseInt(this.q.n ?? '200', 10);
        const frames = parseInt(this.q.frames ?? '300', 10);
        this.board.root.active = false;
        this.poolBench = new PoolBench(this.ctx.topLayer, mode, n, frames, (r: PoolBenchResult) => {
            this.poolBench = null;
            this.report({ bench: 'pool', ...r, ua: typeof navigator !== 'undefined' ? navigator.userAgent : '' });
        });
    }
}

