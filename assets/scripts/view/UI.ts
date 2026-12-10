import { Button, Color, Label, Layers, Node, Sprite, UIOpacity, UITransform, Vec3 } from 'cc';
import { Res } from './Res';

/**
 * 用代码搭界面的小工具。这个 Demo 的界面全部用代码生成（没有预制体），
 * 好处是所有布局都在 TypeScript 里，能 code review、能 diff；缺点是不如编辑器直观。
 */
export const COLORS = {
    cream: new Color(255, 250, 240, 255),
    creamDark: new Color(246, 232, 214, 255),
    pink: new Color(244, 143, 177, 255),
    pinkDeep: new Color(216, 87, 135, 255),
    pinkLight: new Color(255, 214, 228, 255),
    mint: new Color(122, 204, 176, 255),
    green: new Color(92, 186, 112, 255),
    brown: new Color(110, 72, 60, 255),
    text: new Color(96, 62, 70, 255),
    white: new Color(255, 255, 255, 255),
    gold: new Color(255, 196, 72, 255),
    gray: new Color(190, 180, 186, 255),
    shade: new Color(40, 20, 40, 150),
    tileA: new Color(255, 247, 236, 255),
    tileB: new Color(255, 236, 226, 255),
};

export function makeNode(name: string, parent: Node | null, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    const t = n.addComponent(UITransform);
    t.setContentSize(w, h);
    if (parent) parent.addChild(n);
    return n;
}

export function setPos(n: Node, x: number, y: number): Node {
    n.setPosition(x, y, 0);
    return n;
}

export interface SpriteOpts {
    color?: Color;
    sliced?: boolean;
    name?: string;
}

export function makeSprite(parent: Node | null, frame: string, w: number, h: number, opts: SpriteOpts = {}): Sprite {
    const n = makeNode(opts.name ?? frame, parent, w, h);
    const sp = n.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (opts.sliced) sp.type = Sprite.Type.SLICED;
    sp.spriteFrame = Res.frame(frame);
    n.getComponent(UITransform)!.setContentSize(w, h);
    if (opts.color) sp.color = opts.color;
    return sp;
}

export interface LabelOpts {
    w?: number;
    h?: number;
    align?: 'left' | 'center' | 'right';
    bold?: boolean;
    outline?: Color;
    name?: string;
}

export function makeLabel(parent: Node | null, text: string, size: number, color: Color, opts: LabelOpts = {}): Label {
    const n = makeNode(opts.name ?? 'label', parent, opts.w ?? 0, opts.h ?? 0);
    const lb = n.addComponent(Label);
    lb.string = text;
    lb.fontSize = size;
    lb.lineHeight = Math.round(size * 1.2);
    lb.color = color;
    lb.isBold = !!opts.bold;
    lb.horizontalAlign =
        opts.align === 'left' ? Label.HorizontalAlign.LEFT : opts.align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
    lb.verticalAlign = Label.VerticalAlign.CENTER;
    if (opts.w) {
        lb.overflow = Label.Overflow.SHRINK;
        // 高度放不下两行的，当单行处理：太长就缩小字号，而不是折行
        lb.enableWrapText = (opts.h ?? 0) >= size * 2.2;
        n.getComponent(UITransform)!.setContentSize(opts.w, opts.h ?? Math.round(size * 1.4));
    }
    if (opts.outline) {
        lb.enableOutline = true;
        lb.outlineColor = opts.outline;
        lb.outlineWidth = 3;
    }
    return lb;
}

export interface ButtonOpts {
    color?: Color;
    text?: string;
    textSize?: number;
    textColor?: Color;
    icon?: string;
    iconSize?: number;
    frame?: string;
    name?: string;
}

/** 圆角底 + 文字（可选图标）的按钮，按下缩放 */
export function makeButton(parent: Node, w: number, h: number, onClick: () => void, opts: ButtonOpts = {}): Node {
    const frame = opts.frame ?? 'ui_round';
    const bg = makeSprite(parent, frame, w, h, { color: opts.color ?? COLORS.pink, sliced: frame === 'ui_round', name: opts.name ?? 'btn' });
    const n = bg.node;
    const btn = n.addComponent(Button);
    btn.transition = Button.Transition.SCALE;
    btn.zoomScale = 0.92;
    btn.duration = 0.08;
    n.on(Button.EventType.CLICK, onClick);
    let x = 0;
    if (opts.icon) {
        const s = opts.iconSize ?? h * 0.7;
        const icon = makeSprite(n, opts.icon, s, s);
        if (opts.text) {
            setPos(icon.node, -w / 2 + s / 2 + 10, 0);
            x = s / 2;
        }
    }
    if (opts.text) {
        const lb = makeLabel(n, opts.text, opts.textSize ?? 28, opts.textColor ?? COLORS.white, { w: w - 16 - x * 2, h, bold: true, name: 'text' });
        lb.enableWrapText = false; // 按钮文字永远单行，太长就缩字号
        setPos(lb.node, x, 0);
    }
    return n;
}

export function setButtonEnabled(n: Node, on: boolean, color: Color): void {
    const b = n.getComponent(Button);
    if (b) b.interactable = on;
    const sp = n.getComponent(Sprite);
    if (sp) sp.color = on ? color : COLORS.gray;
}

export function opacityOf(n: Node): UIOpacity {
    return n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
}

export function worldPos(n: Node): Vec3 {
    return n.getWorldPosition(new Vec3());
}

/** 秒 → "01:05" */
export function mmss(ms: number): string {
    const s = Math.ceil(ms / 1000);
    const m = Math.floor(s / 60);
    return `${m < 10 ? '0' : ''}${m}:${s % 60 < 10 ? '0' : ''}${s % 60}`;
}

/** 给按钮或图标挂一个红点，返回红点节点（由调用方控制 active） */
export function addRedDot(parent: Node, x: number, y: number): Node {
    const dot = makeSprite(parent, 'ui_dot', 28, 28, { name: 'reddot' }).node;
    setPos(dot, x, y);
    dot.active = false;
    return dot;
}
