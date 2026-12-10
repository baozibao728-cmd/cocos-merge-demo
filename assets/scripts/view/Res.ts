import { assetManager, resources, SpriteFrame } from 'cc';
import type { AssetManager } from 'cc';

/**
 * 图片资源表：启动时把一个目录里的 SpriteFrame 全部加载好，之后按名字同步取。
 *
 * mode = 'atlas'：从 resources/art/atlas 读。这个目录放了 Auto Atlas，打包时所有图被合成一张大图（正式游戏用）。
 * mode = 'single'：从 bench 分包读同样的 PNG，每张图各自是一张纹理（只给 DrawCall 对比测试用）。
 */
export type TexMode = 'atlas' | 'single';

function loadBundle(name: string): Promise<AssetManager.Bundle> {
    return new Promise((resolve, reject) =>
        assetManager.loadBundle(name, (err, b) => (err ? reject(err) : resolve(b))),
    );
}

export class Res {
    private static frames = new Map<string, SpriteFrame>();
    static mode: TexMode = 'atlas';

    static async load(mode: TexMode): Promise<void> {
        Res.mode = mode;
        const bundle = mode === 'atlas' ? resources : await loadBundle('bench');
        const dir = mode === 'atlas' ? 'art/atlas' : 'single';
        const infos = bundle.getDirWithPath(dir, SpriteFrame);
        const assets = await new Promise<SpriteFrame[]>((resolve, reject) =>
            bundle.loadDir(dir, SpriteFrame, (err, list) => (err ? reject(err) : resolve(list))),
        );
        // getDirWithPath 返回 "art/atlas/bake_1/spriteFrame" 这样的路径，取倒数第二段当名字
        const byUuid = new Map(assets.map((a) => [a.uuid, a]));
        for (const info of infos) {
            const parts = info.path.split('/');
            const frame = byUuid.get(info.uuid);
            if (frame) Res.frames.set(parts[parts.length - 2], frame);
        }
        // 9 宫格切片的边距（圆角不被拉伸）
        Res.setInsets('ui_round', 24);
        Res.setInsets('ui_bar', 9);
        Res.setInsets('ui_frame', 28);
    }

    private static setInsets(name: string, v: number): void {
        const f = Res.frames.get(name);
        if (!f) return;
        f.insetLeft = f.insetRight = f.insetTop = f.insetBottom = v;
    }

    static frame(name: string): SpriteFrame {
        const f = Res.frames.get(name);
        if (!f) throw new Error('缺少图片 ' + name);
        return f;
    }

    static has(name: string): boolean {
        return Res.frames.has(name);
    }

    static loadBg(): Promise<SpriteFrame> {
        return new Promise((resolve, reject) =>
            resources.load('art/bg/bg_cloud/spriteFrame', SpriteFrame, (err, f) => (err ? reject(err) : resolve(f))),
        );
    }
}
