import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../../src/backends/pixels/pixelFrame";
import {UiRect} from "../../../src/engine/ui";

export interface PanelArea {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

const NO_AREA: PanelArea = {x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN};
const NO_PIXELS = 0;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
export const PANEL_CHANNEL_LIMIT = 8;

export function panelArea(world: DebugWorld, name: string): PanelArea {
    let area = NO_AREA;
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) area = {x: row.rect.x, y: row.rect.y, width: row.rect.width, height: row.rect.height};
    });
    return area;
}

export function fitsScreen(area: PanelArea, columns: number, rows: number): boolean {
    return area.x >= 0 && area.y >= 0 && area.x + area.width <= columns && area.y + area.height <= rows && area.width > 0 && area.height > 0;
}

export function panelPixelShare(frame: PixelFrame, area: PanelArea, channelLimit: number = PANEL_CHANNEL_LIMIT): number {
    const left = Math.round(area.x * frame.pixelsPerScreenUnitX), top = Math.round(area.y * frame.pixelsPerScreenUnitY);
    const right = Math.round((area.x + area.width) * frame.pixelsPerScreenUnitX), bottom = Math.round((area.y + area.height) * frame.pixelsPerScreenUnitY);
    let panelPixels = NO_PIXELS, allPixels = NO_PIXELS;
    for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
            const at = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
            allPixels++;
            if (frame.rgba[at + RED] < channelLimit && frame.rgba[at + GREEN] < channelLimit && frame.rgba[at + BLUE] < channelLimit) panelPixels++;
        }
    }
    return allPixels === NO_PIXELS ? NO_PIXELS : panelPixels / allPixels;
}
