import type {Component, Entity} from "../../core";
import {NotSaved} from "../../scene/notSaved";
import {Parent} from "../../translation/parent";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiInteractable} from "../input/uiInteractable";
import {borderInsetOf} from "../layout/flexStyle";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiOffset} from "../node/uiOffset";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiText} from "../node/uiText";
import {lineWidthUnits} from "../text/textColumns";
import type {UiTextMetrics} from "../text/textMetrics";
import {wrapTextLines} from "../text/wrapTextLines";
import {UiToast, UiToastStack} from "./uiToast";
import type {UiToastLook} from "./uiToast";
import {UI_TOAST_SORT_ORDER} from "./uiToastTheme";
import type {UiToastTheme} from "./uiToastTheme";

const SCREEN_END = 1;
const BORDER_SIDES = 2;
const MIN_TEXT_COLUMNS = 1;
const MIN_LINES = 1;
const LINE_BREAK = "\n";
const TRUNCATION_MARK = "...";

export function toastStackComponents(theme: Readonly<UiToastTheme>): Component[] {
    const offset = Object.assign(new UiOffset(), {anchorX: SCREEN_END, anchorY: SCREEN_END, x: -theme.marginX, y: -theme.marginY});
    const layout = Object.assign(new UiLayout(), {direction: "column", gap: theme.gap, align: "end"});
    return [new UiToastStack(), offset, layout, Object.assign(new UiSortOrder(), {order: UI_TOAST_SORT_ORDER}), new UiBlocksGameInput(), new NotSaved()];
}

function truncatedLine(line: string, widthUnits: number, metrics: UiTextMetrics): string {
    const roomUnits = widthUnits - lineWidthUnits(TRUNCATION_MARK, metrics);
    let usedUnits = 0, kept = 0;
    for (const glyph of line) {
        usedUnits += metrics.advanceOf(glyph.codePointAt(0)!);
        if (usedUnits > roomUnits) break;
        kept += glyph.length;
    }
    return line.slice(0, kept) + TRUNCATION_MARK;
}

export function toastLines(text: string, theme: Readonly<UiToastTheme>, metrics: UiTextMetrics): string {
    const widthUnits = theme.maxWidth - BORDER_SIDES * (theme.paddingX + borderInsetOf({border: theme.border}));
    const lines = wrapTextLines(text, Math.max(MIN_TEXT_COLUMNS, widthUnits), metrics);
    const maxLines = Math.max(MIN_LINES, Math.floor(theme.maxLines));
    if (lines.length <= maxLines) return lines.join(LINE_BREAK);
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncatedLine(kept[maxLines - 1], widthUnits, metrics);
    return kept.join(LINE_BREAK);
}

export function toastComponents(text: string, look: UiToastLook, theme: Readonly<UiToastTheme>, stack: Entity, metrics: UiTextMetrics): Component[] {
    const toast = Object.assign(new UiToast(), {durationMs: look.durationMs ?? theme.durationMs});
    const label = Object.assign(new UiText(), {text: toastLines(text, theme, metrics), foreground: look.foreground ?? theme.foreground});
    const box = Object.assign(new UiBox(), {background: theme.background, border: theme.border, borderColor: look.borderColor ?? theme.borderColor});
    const layout = Object.assign(new UiLayout(), {paddingLeft: theme.paddingX, paddingRight: theme.paddingX});
    return [toast, label, box, layout, new UiInteractable(), new Parent(stack)];
}
