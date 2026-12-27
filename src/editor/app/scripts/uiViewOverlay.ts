import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiScaleSnapping} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorUiBox} from "../../editorProtocol";
import type {UiViewGuides, UiViewOverlay} from "../../model/uiViewController";
import type {UiScreenPlacement, UiViewExtent} from "../../model/uiViewPlacement";
import type {ScreenPoint} from "../../model/viewProjection";
import {EditorAppUiViewOverlay} from "./components";
import {EditorAppSystem} from "./editorAppSystem";
import {copyLines, sameLines} from "./sceneViewOverlay";
import {EditorAppUiViewInputSystem} from "./uiViewInput";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppUiViewSystem} from "./uiViewPanel";

const SCREEN_OUTLINE_COLOR = TextColor.hex("#8a96a8");
const SELECTION_COLOR = TextColor.hex("#ffb347");
const HANDLE_COLOR = TextColor.hex("#d8dee9");
const HOVER_COLOR = TextColor.hex("#ffe066");
const CONTENT_COLOR = TextColor.hex("#4fa3f7");
const PADDING_COLOR = TextColor.hex("#7ee08a");
const GAP_COLOR = TextColor.hex("#c878ff");
const DROP_COLOR = TextColor.hex("#ffe066");
const THIN = 1;
const THICK = 2;
const HANDLE_WIDTH_UNITS = 1;
const LINES_COMPONENTS = {write: {lines: UiLines}};

class UiOverlayPen {
    public constructor(private readonly lines: UiLines, private readonly rootScale: number) {
    }

    public segment(from: ScreenPoint, to: ScreenPoint, color: TextColor, thickness: number): void {
        const scale = this.rootScale;
        this.lines.line(from.x / scale, from.y / scale, to.x / scale, to.y / scale, color, thickness);
    }

    public box(box: EditorUiBox, color: TextColor, thickness: number): void {
        const right = box.x + box.width, bottom = box.y + box.height;
        this.segment({x: box.x, y: box.y}, {x: right, y: box.y}, color, thickness);
        this.segment({x: right, y: box.y}, {x: right, y: bottom}, color, thickness);
        this.segment({x: right, y: bottom}, {x: box.x, y: bottom}, color, thickness);
        this.segment({x: box.x, y: bottom}, {x: box.x, y: box.y}, color, thickness);
    }
}

function drawGuides(pen: UiOverlayPen, guides: UiViewGuides | undefined, withContent: boolean): void {
    if (guides === undefined) return;
    for (const band of guides.padding) pen.box(band, PADDING_COLOR, THIN);
    for (const gap of guides.gaps) pen.box(gap, GAP_COLOR, THIN);
    if (withContent) pen.box(guides.content, CONTENT_COLOR, THIN);
}

function squareHandleOf(snapping: UiScaleSnapping, rootScale: number): UiViewExtent {
    return {width: HANDLE_WIDTH_UNITS, height: HANDLE_WIDTH_UNITS * snapping.deviceUnitsPerUiUnitX(rootScale) / snapping.deviceUnitsPerUiUnitY(rootScale)};
}

export function drawUiViewOverlay(lines: UiLines, placement: UiScreenPlacement | undefined, overlay: UiViewOverlay | undefined, rootScale: number, handleSize: UiViewExtent): void {
    lines.clear();
    if (placement === undefined) return;
    const pen = new UiOverlayPen(lines, rootScale);
    pen.box({x: placement.left, y: placement.top, width: placement.width, height: placement.height}, SCREEN_OUTLINE_COLOR, THIN);
    if (overlay === undefined) return;
    drawGuides(pen, overlay.parent, true);
    drawGuides(pen, overlay.own, false);
    for (const shape of overlay.selected) pen.box(shape.rect, SELECTION_COLOR, shape.primary ? THICK : THIN);
    const highlighted = overlay.highlighted;
    for (const handle of overlay.handles) {
        const lit = highlighted !== undefined && highlighted.horizontal === handle.horizontal && highlighted.vertical === handle.vertical;
        pen.box({x: handle.center.x - handleSize.width * HALF, y: handle.center.y - handleSize.height * HALF, ...handleSize}, lit ? HOVER_COLOR : HANDLE_COLOR, THIN);
    }
    const drop = overlay.dropIndicator;
    if (drop !== undefined) pen.segment(drop.from, drop.to, DROP_COLOR, THICK);
}

export class EditorAppUiViewOverlaySystem extends EditorAppSystem {
    private readonly _overlays = this.createEntityQuery([EditorAppUiViewOverlay, UiLines]);
    private readonly _drawn = new UiLines();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppUiViewSystem, EditorAppUiViewInputSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._overlays);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const state = resources.getOrCreate(EditorAppProject).uiView;
        const controller = state.controller;
        drawUiViewOverlay(this._drawn, controller?.placement(), controller?.overlay(), state.rootScale, squareHandleOf(resources.getOrCreate(UiScaleSnapping), state.rootScale));
        this._overlays.stream(LINES_COMPONENTS).consume(({lines}) => {
            if (sameLines(lines, this._drawn)) return Unchanged;
            copyLines(lines, this._drawn);
            return undefined;
        });
    }
}
