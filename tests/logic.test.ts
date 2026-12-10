/**
 * 逻辑层单测：不启动 Cocos，直接用 Node 跑（node --test）。
 * 能这样测，正是因为数据层和显示层分开了。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ItemConfig } from '../assets/scripts/logic/ItemConfig.ts';
import { BoardModel } from '../assets/scripts/logic/BoardModel.ts';
import { EnergyModel } from '../assets/scripts/logic/EnergyModel.ts';
import { TimeService } from '../assets/scripts/logic/TimeService.ts';
import { GameLogic } from '../assets/scripts/logic/GameLogic.ts';
import { Random } from '../assets/scripts/logic/Random.ts';
import { RedDotTree } from '../assets/scripts/logic/RedDotTree.ts';
import { ObjectPool } from '../assets/scripts/logic/ObjectPool.ts';
import { EventBus } from '../assets/scripts/logic/EventBus.ts';
import { SaveSystem, migrate, sampleV1Save, SAVE_VERSION } from '../assets/scripts/logic/SaveSystem.ts';
import type { KVStorage } from '../assets/scripts/logic/SaveSystem.ts';

const raw = JSON.parse(readFileSync(new URL('../assets/resources/config/game_config.json', import.meta.url), 'utf8'));
const cfg = new ItemConfig(raw);
const MIN = 60 * 1000;

class MemStorage implements KVStorage {
    map = new Map<string, string>();
    getItem(k: string) { return this.map.get(k) ?? null; }
    setItem(k: string, v: string) { this.map.set(k, v); }
    removeItem(k: string) { this.map.delete(k); }
}

function makeGame(startMs = 1_700_000_000_000) {
    let wall = startMs;
    const time = new TimeService(() => wall);
    const logic = new GameLogic(cfg, time, new Random(42));
    return { logic, time, setWall: (v: number) => (wall = v), getWall: () => wall };
}

test('配置表：3 条链、每条 6-8 级、写错会报错', () => {
    assert.equal(raw.chains.length >= 3, true);
    for (const c of raw.chains) assert.ok(c.items.length >= 6 && c.items.length <= 8);
    assert.equal(cfg.item('bake_1').next, 'bake_2');
    assert.equal(cfg.item('bake_7').next, null);
    const bad = JSON.parse(JSON.stringify(raw));
    bad.generators[0].outputs[0].item = 'nope';
    assert.throws(() => new ItemConfig(bad), /不存在的物品/);
});

test('棋盘拖拽：移动 / 合成 / 交换 / 满级弹回 / 拖出去弹回', () => {
    const b = new BoardModel(9, 7, cfg);
    b.put({ r: 0, c: 0 }, b.create('bake_1'));
    b.put({ r: 0, c: 1 }, b.create('bake_1'));
    b.put({ r: 1, c: 0 }, b.create('cream_1'));
    b.put({ r: 2, c: 0 }, b.create('bake_7'));
    b.put({ r: 2, c: 1 }, b.create('bake_7'));

    assert.equal(b.drop({ r: 1, c: 0 }, { r: 1, c: 1 }).kind, 'move');
    const m = b.drop({ r: 0, c: 0 }, { r: 0, c: 1 });
    assert.equal(m.kind, 'merge');
    assert.equal(b.get({ r: 0, c: 1 })?.id, 'bake_2');
    assert.equal(b.get({ r: 0, c: 0 }), null);
    assert.equal(b.drop({ r: 0, c: 1 }, { r: 1, c: 1 }).kind, 'swap');
    assert.equal(b.get({ r: 0, c: 1 })?.id, 'cream_1');
    assert.deepEqual(b.drop({ r: 2, c: 0 }, { r: 2, c: 1 }), { kind: 'bounce', from: { r: 2, c: 0 }, reason: 'max_level' });
    assert.equal(b.drop({ r: 2, c: 0 }, null).kind, 'bounce');
    assert.deepEqual(b.findEmptyNear({ r: 0, c: 0 }), { r: 0, c: 0 });
});

test('体力：按时间补、满了不计时、保留余数', () => {
    const e = new EnergyModel(50, 60, 10, 0);
    assert.equal(e.settle(150 * 1000), 2); // 2.5 个周期只补 2 点
    assert.equal(e.value, 12);
    assert.equal(e.lastRegenAt, 120 * 1000); // 余下的半个周期保留
    assert.equal(e.msToNext(150 * 1000), 30 * 1000);
    e.settle(10_000 * MIN); // 离线很久也只补到上限
    assert.equal(e.value, 50);
    assert.equal(e.msToNext(10_000 * MIN), 0);
});

test('防改时间：往回拨不补体力，时间停在 lastSeen', () => {
    let wall = 100 * MIN;
    const t = new TimeService(() => wall);
    t.init(200 * MIN); // 存档里的 lastSeen 比现在还晚 → 系统时间被往回拨过
    assert.equal(t.rollbackDetected, true);
    assert.equal(t.now(), 200 * MIN);
    const e = new EnergyModel(50, 60, 10, 200 * MIN);
    assert.equal(e.settle(t.now()), 0);
    wall = 230 * MIN; // 真实时间追上来以后才继续算
    assert.equal(e.settle(t.now()), 30);
});

test('服务器对时：本地往前拨，用服务器时间算', () => {
    let wall = 1000 * MIN;
    const t = new TimeService(() => wall);
    t.init(0);
    t.syncServer(500 * MIN); // 服务器说现在是 500 分钟，本地被拨快了 500 分钟
    assert.equal(t.now(), 500 * MIN);
    wall += 5 * MIN;
    assert.equal(t.now(), 505 * MIN);
});

test('完整流程：新手引导 生成 → 合成 → 交单，升级', () => {
    const { logic } = makeGame();
    logic.newGame();
    const events: string[] = [];
    logic.bus.on('levelUp', (e) => events.push('levelUp' + e.level));
    logic.bus.on('tutorial', (e) => events.push('tutorial' + e.step));

    const energy0 = logic.energy.value;
    const tap = logic.tapGenerator({ r: 4, c: 3 });
    assert.equal(tap.ok, true);
    assert.equal(logic.energy.value, energy0 - 1);
    const wheat = logic.board.findAll('bake_1');
    assert.equal(wheat.length, 2); // 预置一个 + 生成一个
    assert.equal(logic.drop(wheat[0], wheat[1]).kind, 'merge');
    assert.equal(logic.redDots.get('orders/0'), 1); // 能交付 → 红点亮
    const coins0 = logic.player.coins;
    assert.equal(logic.deliver(0), true);
    assert.equal(logic.player.coins, coins0 + logic.cfg.raw.levelValue[2] * 2 + 2);
    assert.ok(logic.orders.slots[0]); // 交完自动来新顾客
    assert.equal(logic.tutorial.done, true);

    // 再交两单，经验 2+2+2=6 ≥ 5 → 升到 2 级
    logic.drop({ r: 7, c: 1 }, { r: 7, c: 2 });
    logic.drop({ r: 7, c: 5 }, { r: 8, c: 5 });
    assert.equal(logic.deliver(1), true);
    assert.equal(logic.deliver(2), true);
    assert.equal(logic.player.level, 2);
    assert.deepEqual(events, ['tutorial1', 'tutorial2', 'tutorial3', 'levelUp2']);
});

test('生成器：次数用完进入冷却，到点自动恢复；没体力不能点', () => {
    const { logic, setWall, getWall } = makeGame();
    logic.newGame();
    logic.tutorial.skip();
    const oven = { r: 4, c: 3 };
    for (let i = 0; i < 10; i++) assert.equal(logic.tapGenerator(oven).ok, true);
    assert.deepEqual(logic.tapGenerator(oven), { ok: false, reason: 'cooling' });
    setWall(getWall() + 61 * 1000);
    logic.tick();
    assert.equal(logic.board.get(oven)?.gen?.charges, 10);
    logic.energy.value = 0;
    assert.deepEqual(logic.tapGenerator(oven), { ok: false, reason: 'no_energy' });
});

test('仓库：收纳、取出（生成器的冷却状态一起保存）', () => {
    const { logic } = makeGame();
    logic.newGame();
    assert.equal(logic.store({ r: 6, c: 1 }), true);
    assert.equal(logic.board.get({ r: 6, c: 1 }), null);
    assert.equal(logic.inventory.items[0].id, 'gen_cream');
    assert.equal(logic.retrieve(0), true);
    assert.equal(logic.board.findAll('gen_cream').length, 1);
});

test('存档：保存 → 读取一致；离线 30 分钟补 30 点体力', () => {
    const g1 = makeGame();
    g1.logic.newGame();
    g1.logic.energy.value = 5;
    const store = new MemStorage();
    const ss = new SaveSystem(store, 'save');
    ss.save(g1.logic.toSave());

    const g2 = makeGame(g1.getWall() + 30 * MIN);
    const loaded = ss.load();
    assert.equal(loaded.from, SAVE_VERSION);
    g2.time.init(loaded.data!.lastSeen);
    g2.logic.loadSave(loaded.data!);
    const r = g2.logic.settleOffline(loaded.data!.lastSeen);
    assert.equal(r.energyGained, 30);
    assert.equal(g2.logic.energy.value, 35);
    assert.deepEqual(g2.logic.board.toSave(), g1.logic.board.toSave());
});

test('存档迁移：v1 → v3，未知物品被丢弃，生成器补默认状态', () => {
    const { data, from } = migrate(sampleV1Save(123));
    assert.equal(from, 1);
    assert.equal(data.version, 3);
    assert.equal(data.player.coins, 321);
    assert.equal(data.energy.value, 12);
    assert.equal(data.tutorialStep, 3);
    assert.equal(data.board[3][3]?.id, 'gen_oven');
    const { logic } = makeGame();
    logic.loadSave(data);
    assert.equal(logic.board.get({ r: 8, c: 0 }), null); // old_item_removed 被丢弃
    assert.equal(logic.board.get({ r: 3, c: 3 })?.gen?.charges, 10);
    assert.throws(() => migrate({ version: 99 }), /比游戏/);
});

test('存档损坏：用备份恢复', () => {
    const store = new MemStorage();
    const ss = new SaveSystem(store, 'save');
    const { logic } = makeGame();
    logic.newGame();
    ss.save(logic.toSave());
    ss.load(); // 读成功一次 → 写备份
    store.setItem('save', '{坏掉的 json');
    const r = ss.load();
    assert.equal(r.usedBackup, true);
    assert.ok(r.data);
});

test('红点树：子节点亮，父节点跟着亮', () => {
    const t = new RedDotTree();
    const seen: number[] = [];
    t.on('menu', (n) => seen.push(n));
    t.set('menu/gift', true);
    t.set('menu/mail', 3);
    assert.equal(t.get('menu'), 4);
    t.set('menu/gift', false);
    t.set('menu/mail', 0);
    assert.equal(t.get('menu'), 0);
    assert.deepEqual(seen, [0, 1, 4, 3, 0]);
});

test('事件总线 offTarget、对象池复用', () => {
    const bus = new EventBus<{ a: number }>();
    const owner = {};
    let sum = 0;
    bus.on('a', (n) => (sum += n), owner);
    bus.emit('a', 2);
    bus.offTarget(owner);
    bus.emit('a', 5);
    assert.equal(sum, 2);

    const pool = new ObjectPool(() => ({ v: 0 }), (o) => (o.v = 0));
    const a = pool.get();
    a.v = 9;
    pool.put(a);
    assert.equal(pool.get(), a);
    assert.equal(a.v, 0);
    assert.equal(pool.created, 1);
});
