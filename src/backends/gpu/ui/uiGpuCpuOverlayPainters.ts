import {UiLinesPainter} from "../../../engine/ui/lines/uiLinesPainter";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";

export type CpuOverlayPainterCheck = (painterOrNone: UiDrawPainter | undefined) => boolean;

export function staysOnCpuOverlay(painterOrNone: UiDrawPainter | undefined): boolean {
    return painterOrNone instanceof UiLinesPainter || painterOrNone instanceof UiWorldViewGpuPainter;
}
