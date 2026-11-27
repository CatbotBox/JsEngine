import type {UiDrawList} from "../../engine/ui/uiDrawList";
import {UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y} from "../../engine/ui/uiDrawList";
import {SnappedUiRect, snappedUiEdge} from "../../engine/ui/uiSnapping";
import type {ScreenBuffer} from "./cellGrid";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";
import {SpriteCellRasterizer} from "./2d/spriteCellRasterizer";

const UI_DEPTH = -Infinity;
const HALF_ROWS_PER_CELL = 2;

export class UiCellImages {
    private readonly _rasterizer = new SpriteCellRasterizer();
    private readonly _defaultSettings = new SpriteCellPassSettings();
    private readonly _area = new SnappedUiRect();
    private _begun = false;

    public beginFrame(): void {
        this._begun = false;
    }

    public draw(screen: ScreenBuffer, settings: SpriteCellPassSettings | undefined, list: UiDrawList, command: number, unit: number, clip: SnappedUiRect): void {
        const image = list.images[command];
        if (image === undefined) return;
        if (!this._begun) {
            this._rasterizer.beginFrame(screen, screen.cellWidth, screen.cellHeight, (settings ?? this._defaultSettings).toRasterizerConfig());
            this._begun = true;
        }
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        const x = snappedUiEdge(geometry[base + UI_DRAW_X], unit);
        const halfRowY = snappedUiEdge(geometry[base + UI_DRAW_Y], unit * HALF_ROWS_PER_CELL);
        this._rasterizer.blitSprite(image, x, halfRowY, UI_DEPTH, list.tints[command], list.opacities[command], clip);
        const area = this._area.set(x, Math.floor(halfRowY / HALF_ROWS_PER_CELL), x + image.sizeX, Math.ceil((halfRowY + image.sizeY) / HALF_ROWS_PER_CELL)).intersect(clip);
        if (!area.isEmpty) this._rasterizer.paintOver(area);
    }
}
