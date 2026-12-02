import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {UI_DRAW_FLOATS, UI_DRAW_HEIGHT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y} from "../../engine/ui/node/uiDrawList";
import {snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {PixelFramebuffer} from "./pixelFramebuffer";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {SpritePixelRasterizer} from "./2d/spritePixelRasterizer";

const UI_DEPTH = -Infinity;

export class UiPixelImages {
    private readonly _rasterizer = new SpritePixelRasterizer();
    private readonly _defaultSettings = new SpritePixelPassSettings();
    private _begun = false;

    public beginFrame(): void {
        this._begun = false;
    }

    public draw(framebuffer: PixelFramebuffer, settings: SpritePixelPassSettings | undefined, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: SnappedUiRect): void {
        const image = list.images[command];
        if (image === undefined) return;
        if (!this._begun) {
            this._rasterizer.beginFrame(framebuffer, (settings ?? this._defaultSettings).toRasterizerConfig());
            this._begun = true;
        }
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        const xPx = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx);
        const yPx = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
        const widthPx = snappedUiEdge(geometry[base + UI_DRAW_WIDTH], unitWidthPx), heightPx = snappedUiEdge(geometry[base + UI_DRAW_HEIGHT], unitHeightPx);
        this._rasterizer.blitSprite(image, xPx, yPx, widthPx, heightPx, UI_DEPTH, list.tints[command], list.opacities[command], clip);
    }
}
