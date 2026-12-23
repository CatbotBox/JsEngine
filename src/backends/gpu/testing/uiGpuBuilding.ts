import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import type {GlyphSource} from "../../../engine/rendering/text/glyphSource";
import type {TextColor} from "../../../engine/rendering/textColor";
import {UiFontTextMetrics} from "../../../engine/ui/font/uiFontTextMetrics";
import type {UiFontTextPainter} from "../../../engine/ui/font/uiFontTextPainter";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UI_GPU_INSTANCE_WORDS} from "../ui/uiGpuInstances";
import {decodeUiGpuInstance} from "./uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges} from "./uiGpuReferenceRaster";

const UNSCALED = 1;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const PIXEL_FONT = new PixelFontGlyphSource();

export const FAR_AWAY_UNITS = 10000;
export const BUILT_FRAME = {widthPx: 320, heightPx: 160};
export const WHOLE_BUILT_FRAME = edges(0, 0, BUILT_FRAME.widthPx, BUILT_FRAME.heightPx);

export function edges(left: number, top: number, right: number, bottom: number): UiGpuEdges {
    return {left, top, right, bottom};
}

export function drawListOf(draw: (list: UiDrawList) => void, scale: number = UNSCALED, painterOrNone?: UiFontTextPainter): UiDrawList {
    const list = new UiDrawList();
    if (painterOrNone !== undefined) list.textMetrics = new UiFontTextMetrics(painterOrNone.face, painterOrNone);
    list.clear();
    list.beginRoot(scale);
    list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
    draw(list);
    list.finish();
    return list;
}

export function drawText(list: UiDrawList, text: string, x: number, y: number, color: TextColor): void {
    list.beginProseText(x, y, color);
    for (const glyph of text) list.addGlyph(glyph.codePointAt(0)!, list.textMetrics.advanceOf(glyph.codePointAt(0)!));
}

export function decodedInstances(words: Uint32Array, count: number = words.length / UI_GPU_INSTANCE_WORDS): DecodedUiGpuInstance[] {
    return Array.from({length: count}, (_, index) => decodeUiGpuInstance(words, index));
}

export function builtInstances(list: UiDrawList, builder: UiGpuInstanceBuilder = new UiGpuInstanceBuilder(), size = BUILT_FRAME, glyphs: GlyphSource = PIXEL_FONT): DecodedUiGpuInstance[] {
    const {words, count} = builder.build(list, size.widthPx, size.heightPx, PIXELS_PER_SCREEN_UNIT_X, glyphs);
    return decodedInstances(words, count);
}
