import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import type {Color} from "../../engine/rendering/color";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {PixelFramebuffer} from "./pixelFramebuffer";
import type {ReadyPictures} from "./2d/readyPictures";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {SpritePixelRasterizer} from "./2d/spritePixelRasterizer";
import {snapImageRect} from "./uiCommandSnapping";

const UI_DEPTH = -Infinity;

export class UiPixelImages {
    private readonly _rasterizer = new SpritePixelRasterizer();
    private readonly _defaultSettings = new SpritePixelPassSettings();
    private readonly _rect = new SnappedUiRect();
    private _begun = false;
    private _readyPictures: ReadyPictures | undefined;

    public beginFrame(readyPictures: ReadyPictures): void {
        this._begun = false;
        this._readyPictures = readyPictures;
    }

    public draw(framebuffer: PixelFramebuffer, settings: SpritePixelPassSettings | undefined, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: SnappedUiRect): void {
        const image = list.images[command];
        if (image === undefined) return;
        if (!this._begun) {
            this._rasterizer.beginFrame(framebuffer, (settings ?? this._defaultSettings).toRasterizerConfig(), this._readyPictures);
            this._begun = true;
        }
        const rect = snapImageRect(list, command, unitWidthPx, unitHeightPx, this._rect);
        this._rasterizer.blitSprite(image, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top, UI_DEPTH, list.tints[command] as Color, list.opacities[command], clip);
    }
}
