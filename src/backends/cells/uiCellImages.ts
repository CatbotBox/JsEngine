import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {UI_DRAW_CLIP_BOTTOM, UI_DRAW_CLIP_TOP, UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y} from "../../engine/ui/node/uiDrawList";
import type {Color} from "../../engine/rendering/color";
import {SnappedUiRect, snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import type {ScreenBuffer} from "./screenBuffer";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";
import {SpriteCellRasterizer} from "./2d/spriteCellRasterizer";
import {imageAtOnePixelPerUnit} from "./2d/spriteUnitImages";

const UI_DEPTH = -Infinity;
const HALF_ROWS_PER_CELL = 2;

class HalfRowClip {
    public left = 0;
    public topHalfRow = 0;
    public right = 0;
    public bottomHalfRow = 0;

    public get isEmpty(): boolean {
        return this.left >= this.right || this.topHalfRow >= this.bottomHalfRow;
    }
}

export class UiCellImages {
    private readonly _rasterizer = new SpriteCellRasterizer();
    private readonly _defaultSettings = new SpriteCellPassSettings();
    private readonly _clip = new HalfRowClip();
    private readonly _area = new SnappedUiRect();
    private _begun = false;

    public beginFrame(): void {
        this._begun = false;
    }

    public draw(screen: ScreenBuffer, settings: SpriteCellPassSettings | undefined, list: UiDrawList, command: number, unit: number, columns: SnappedUiRect): void {
        const listed = list.images[command];
        if (listed === undefined) return;
        const image = imageAtOnePixelPerUnit(listed);
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        const halfRowUnit = unit * HALF_ROWS_PER_CELL;
        const clip = this._clip;
        clip.left = columns.left;
        clip.right = columns.right;
        clip.topHalfRow = Math.max(0, snappedUiEdge(geometry[base + UI_DRAW_CLIP_TOP], halfRowUnit));
        clip.bottomHalfRow = Math.min(screen.cellHeight * HALF_ROWS_PER_CELL, snappedUiEdge(geometry[base + UI_DRAW_CLIP_BOTTOM], halfRowUnit));
        if (clip.isEmpty) return;
        if (!this._begun) {
            this._rasterizer.beginFrame(screen, screen.cellWidth, screen.cellHeight, (settings ?? this._defaultSettings).toRasterizerConfig());
            this._begun = true;
        }
        const x = snappedUiEdge(geometry[base + UI_DRAW_X], unit);
        const halfRowY = snappedUiEdge(geometry[base + UI_DRAW_Y], halfRowUnit);
        this._rasterizer.blitSprite(image, x, halfRowY, UI_DEPTH, list.tints[command] as Color, list.opacities[command], clip);
        const topHalfRow = Math.max(halfRowY, clip.topHalfRow), bottomHalfRow = Math.min(halfRowY + image.sizeY, clip.bottomHalfRow);
        const area = this._area.set(
            Math.max(x, clip.left), Math.floor(topHalfRow / HALF_ROWS_PER_CELL),
            Math.min(x + image.sizeX, clip.right), Math.ceil(bottomHalfRow / HALF_ROWS_PER_CELL),
        );
        if (!area.isEmpty) this._rasterizer.paintOver(area);
    }
}
