import {ThreeD} from "../../../src/backends/pixels";
import type {World} from "../../../src/engine/core";
import {HostedWorldRendering} from "../../../src/engine/hostedWorlds";
import {glyphSizeKey, HostGlyphSource} from "../../../src/engine/rendering/text";
import type {GlyphSource} from "../../../src/engine/rendering/text";

const COARSE_PIXEL_PX = 16;
const NO_SUPERSAMPLING = 1;

class BlankGlyphs implements GlyphSource {
    private readonly _masks = new Map<number, Uint8Array>();

    public coverage(_codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        const key = glyphSizeKey(widthPx, heightPx), known = this._masks.get(key);
        if (known !== undefined) return known;
        const mask = new Uint8Array(widthPx * heightPx);
        this._masks.set(key, mask);
        return mask;
    }
}

export function drawMeshesCoarsely(world: World): void {
    const settings = world.resources.getOrCreate(ThreeD.MeshPixelPassSettings);
    settings.framebufferPixelsPerRasterPixel = COARSE_PIXEL_PX;
    settings.supersampleX = settings.supersampleY = NO_SUPERSAMPLING;
}

export function drawSketches(world: World): void {
    const {resources} = world, rendering = resources.tryGet(HostedWorldRendering);
    resources.insert(new HostGlyphSource(new BlankGlyphs()));
    if (rendering === undefined) return;
    resources.insert(new HostedWorldRendering(rendering.kind, (child, frames, passes) => {
        rendering.install(child, frames, passes);
        drawMeshesCoarsely(child);
    }));
}
