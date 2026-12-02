import {ScreenBuffer} from "../screenBuffer";
import {NO_COLOR} from "../cellFrame";
import {WHITE_RGB, RED_SHIFT, GREEN_SHIFT, CHANNEL_MASK, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";

const HALF_ROWS_PER_CELL = 2;
const RGBA_BYTES_LOG2 = 2;

export interface SpriteCellRasterizerConfig {
    maxDepthFade: number;
    colorQuantMask: number;
    backgroundColor: number;
    halfBlock: boolean;
}

export interface BlittableSpriteImage {
    readonly sizeX: number;
    readonly sizeY: number;
    readonly rgba: Uint8Array;
}

export interface SpriteCellClip {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface SpriteHalfRowClip {
    readonly left: number;
    readonly topHalfRow: number;
    readonly right: number;
    readonly bottomHalfRow: number;
}

const UNCLIPPED: SpriteHalfRowClip = {left: -Infinity, topHalfRow: -Infinity, right: Infinity, bottomHalfRow: Infinity};

function clampToByte(value: number): number {
    return value <= 0 ? 0 : value >= CHANNEL_MAX ? CHANNEL_MAX : Math.round(value);
}

function averagedRgb(topCovered: boolean, topRgb: number, bottomCovered: boolean, bottomRgb: number, backgroundRgb: number, quantMask: number): number {
    const a = topCovered ? topRgb : backgroundRgb;
    const b = bottomCovered ? bottomRgb : backgroundRgb;
    const r = (((a >> RED_SHIFT) & CHANNEL_MASK) + ((b >> RED_SHIFT) & CHANNEL_MASK)) >> 1;
    const g = (((a >> GREEN_SHIFT) & CHANNEL_MASK) + ((b >> GREEN_SHIFT) & CHANNEL_MASK)) >> 1;
    const bl = ((a & CHANNEL_MASK) + (b & CHANNEL_MASK)) >> 1;
    return ((r << RED_SHIFT) | (g << GREEN_SHIFT) | bl) & quantMask;
}

export class SpriteCellRasterizer {
    private depthTop = new Float32Array(0);
    private colorTop = new Int32Array(0);
    private depthBottom = new Float32Array(0);
    private colorBottom = new Int32Array(0);
    private resolveDepth = new Float32Array(0);
    private resolveColor = new Int32Array(0);

    private screenBuffer!: ScreenBuffer;
    private config!: SpriteCellRasterizerConfig;
    private width = 0;
    private height = 0;

    public beginFrame(screenBuffer: ScreenBuffer, width: number, height: number, config: SpriteCellRasterizerConfig): void {
        this.screenBuffer = screenBuffer;
        this.config = config;
        this.width = width;
        this.height = height;

        const cellCount = width * height;
        if (this.depthTop.length < cellCount) {
            this.depthTop = new Float32Array(cellCount);
            this.colorTop = new Int32Array(cellCount);
            this.depthBottom = new Float32Array(cellCount);
            this.colorBottom = new Int32Array(cellCount);
        }
        this.depthTop.fill(Number.POSITIVE_INFINITY, 0, cellCount);
        this.depthBottom.fill(Number.POSITIVE_INFINITY, 0, cellCount);
    }

    public blitSprite(image: BlittableSpriteImage, dstX: number, dstHalfRowY: number, depth: number, tint: number = WHITE_RGB, opacity: number = 1, clip: SpriteHalfRowClip = UNCLIPPED): void {
        const {width, height, config} = this;
        if (width === 0 || height === 0) return;
        const {sizeX, sizeY, rgba} = image;
        if (opacity <= 0) return;

        const bg = config.backgroundColor;
        const bgR = (bg >> RED_SHIFT) & CHANNEL_MASK, bgG = (bg >> GREEN_SHIFT) & CHANNEL_MASK, bgB = bg & CHANNEL_MASK;
        let fade = config.maxDepthFade === Number.POSITIVE_INFINITY ? 1 : 1 - depth / config.maxDepthFade;
        if (fade < 0) fade = 0;
        else if (fade > 1) fade = 1;
        const quantMask = config.colorQuantMask;
        const tintR = ((tint >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX, tintG = ((tint >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX, tintB = (tint & CHANNEL_MASK) / CHANNEL_MAX;
        const tinted = tint !== WHITE_RGB;

        const colStart = Math.max(dstX < 0 ? -dstX : 0, clip.left - dstX);
        const colEnd = Math.min(sizeX, width - dstX, clip.right - dstX);
        const rowStart = Math.max(dstHalfRowY < 0 ? -dstHalfRowY : 0, clip.topHalfRow - dstHalfRowY);
        const rowEnd = Math.min(sizeY, height * HALF_ROWS_PER_CELL - dstHalfRowY, clip.bottomHalfRow - dstHalfRowY);

        const {depthTop, colorTop, depthBottom, colorBottom} = this;

        for (let py = rowStart; py < rowEnd; py++) {
            const halfRow = dstHalfRowY + py;
            const top = (halfRow & 1) === 0;
            const depths = top ? depthTop : depthBottom;
            const colors = top ? colorTop : colorBottom;
            const cellRowIndex = (halfRow >> 1) * width + dstX;
            const pixelRowIndex = py * sizeX;

            for (let px = colStart; px < colEnd; px++) {
                const p = (pixelRowIndex + px) << RGBA_BYTES_LOG2;
                const alpha = (rgba[p + 3] / CHANNEL_MAX) * opacity;
                if (alpha <= 0) continue;
                const idx = cellRowIndex + px;
                if (depths[idx] < depth) continue;

                let r: number = rgba[p], g: number = rgba[p + 1], b: number = rgba[p + 2];
                if (tinted) {
                    r *= tintR;
                    g *= tintG;
                    b *= tintB;
                }
                if (alpha < 1) {
                    r = bgR + (r - bgR) * alpha;
                    g = bgG + (g - bgG) * alpha;
                    b = bgB + (b - bgB) * alpha;
                }
                if (fade < 1) {
                    r *= fade;
                    g *= fade;
                    b *= fade;
                }

                depths[idx] = depth;
                colors[idx] = ((clampToByte(r) << RED_SHIFT) | (clampToByte(g) << GREEN_SHIFT) | clampToByte(b)) & quantMask;
            }
        }
    }

    public endFrame(): void {
        const cellCount = this.width * this.height;
        if (cellCount === 0) return;
        if (this.config.halfBlock) {
            this.screenBuffer.mergeRgbSplitLayer(this.depthTop, this.colorTop, this.depthBottom, this.colorBottom);
            return;
        }

        if (this.resolveDepth.length < cellCount) {
            this.resolveDepth = new Float32Array(cellCount);
            this.resolveColor = new Int32Array(cellCount);
        }
        const {depthTop, colorTop, depthBottom, colorBottom, resolveDepth, resolveColor} = this;
        const bg = this.config.backgroundColor;
        const quantMask = this.config.colorQuantMask;
        for (let i = 0; i < cellCount; i++) {
            const dTop = depthTop[i], dBottom = depthBottom[i];
            const topCovered = dTop < Number.POSITIVE_INFINITY;
            const bottomCovered = dBottom < Number.POSITIVE_INFINITY;
            if (!topCovered && !bottomCovered) {
                resolveDepth[i] = Number.POSITIVE_INFINITY;
                continue;
            }
            resolveDepth[i] = dTop < dBottom ? dTop : dBottom;
            resolveColor[i] = averagedRgb(topCovered, colorTop[i], bottomCovered, colorBottom[i], bg, quantMask);
        }
        this.screenBuffer.mergeRgbLayer(resolveDepth, resolveColor);
    }

    public paintOver(area: SpriteCellClip): void {
        const {width, screenBuffer, config, depthTop, colorTop, depthBottom, colorBottom} = this;
        const left = Math.max(0, area.left), right = Math.min(width, area.right);
        const top = Math.max(0, area.top), bottom = Math.min(this.height, area.bottom);
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const i = y * width + x;
                const dTop = depthTop[i], dBottom = depthBottom[i];
                const topCovered = dTop < Number.POSITIVE_INFINITY;
                const bottomCovered = dBottom < Number.POSITIVE_INFINITY;
                if (!topCovered && !bottomCovered) continue;
                const depth = dTop < dBottom ? dTop : dBottom;
                if (config.halfBlock) screenBuffer.setRgbSplit(x, y, depth, topCovered ? colorTop[i] : NO_COLOR, bottomCovered ? colorBottom[i] : NO_COLOR);
                else screenBuffer.setRgb(x, y, depth, averagedRgb(topCovered, colorTop[i], bottomCovered, colorBottom[i], config.backgroundColor, config.colorQuantMask));
                depthTop[i] = Number.POSITIVE_INFINITY;
                depthBottom[i] = Number.POSITIVE_INFINITY;
            }
        }
    }
}
