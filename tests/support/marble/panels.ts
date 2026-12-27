import type {DebugWorld} from "../../../src/engine/core";
import {RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../../src/backends/pixels/pixelFrame";
import {UiBox} from "../../../src/engine/ui";
import {UiBoxPaint} from "../../../src/engine/ui/boxPaint";
import {CHANNEL_MASK, CHANNEL_MAX, Color, GREEN_SHIFT, RED_SHIFT, resolveTextColorRgb} from "../../../src/engine/rendering";
import {panelEntity} from "../uiPanels";
import type {PanelArea} from "../uiPanels";

type Rgb = readonly [number, number, number];

const NO_PIXELS = 0;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const PANEL_CHANNEL_LIMIT = 8;
const PANEL_COLOR_LIMIT: Rgb = [PANEL_CHANNEL_LIMIT, PANEL_CHANNEL_LIMIT, PANEL_CHANNEL_LIMIT];
const FULLY_OPAQUE = 1;
const NO_BORDER = "none";

export function glazed(world: DebugWorld, name: string): boolean {
    const entity = panelEntity(world, name);
    if (entity === undefined) return false;
    const paint = world.entityManager.getComponent<UiBoxPaint>(entity, UiBoxPaint), box = world.entityManager.getComponent<UiBox>(entity, UiBox);
    return paint !== undefined && box !== undefined && box.border === NO_BORDER && paint.hairlineColor === box.borderColor && paint.fillOpacity < FULLY_OPAQUE;
}

export function glassColorLimit(world: DebugWorld, name: string): Rgb {
    const entity = panelEntity(world, name);
    const paint = entity === undefined ? undefined : world.entityManager.getComponent<UiBoxPaint>(entity, UiBoxPaint);
    if (paint === undefined) return PANEL_COLOR_LIMIT;
    const seenThrough = CHANNEL_MAX * (FULLY_OPAQUE - paint.fillOpacity), fill = resolveTextColorRgb(paint.fillColor, Color.BLACK);
    const limitOf = (channel: number): number => Math.ceil(channel * paint.fillOpacity + seenThrough) + PANEL_CHANNEL_LIMIT;
    return [limitOf((fill >> RED_SHIFT) & CHANNEL_MASK), limitOf((fill >> GREEN_SHIFT) & CHANNEL_MASK), limitOf(fill & CHANNEL_MASK)];
}

export function panelPixelShare(frame: PixelFrame, area: PanelArea, colorLimit: Rgb = PANEL_COLOR_LIMIT): number {
    const left = Math.round(area.x * frame.pixelsPerScreenUnitX), top = Math.round(area.y * frame.pixelsPerScreenUnitY);
    const right = Math.round((area.x + area.width) * frame.pixelsPerScreenUnitX), bottom = Math.round((area.y + area.height) * frame.pixelsPerScreenUnitY);
    let panelPixels = NO_PIXELS, allPixels = NO_PIXELS;
    for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
            const at = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
            allPixels++;
            if (frame.rgba[at + RED] < colorLimit[RED] && frame.rgba[at + GREEN] < colorLimit[GREEN] && frame.rgba[at + BLUE] < colorLimit[BLUE]) panelPixels++;
        }
    }
    return allPixels === NO_PIXELS ? NO_PIXELS : panelPixels / allPixels;
}
