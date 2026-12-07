import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorUiBox} from "../../editorProtocol";
import type {UiViewGuides, UiViewOverlay} from "../../model/uiViewController";
import type {UiScreenPlacement} from "../../model/uiViewPlacement";
import type {ScreenPoint} from "../../model/viewProjection";
import {EditorAppUiView} from "./components";
import {copyLines, sameLines} from "./sceneViewOverlay";
import {EditorAppUiViewInputSystem} from "./uiViewInput";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppUiViewSystem} from "./uiViewPanel";

const SCREEN_OUTLINE_COLOR = TextColor.rgb(0x8a, 0x96, 0xa8);
const SELECTION_COLOR = TextColor.rgb(0xff, 0xb3, 0x47);
const HANDLE_COLOR = TextColor.rgb(0xd8, 0xde, 0xe9);
const HOVER_COLOR = TextColor.rgb(0xff, 0xe0, 0x66);
const CONTENT_COLOR = TextColor.rgb(0x4f, 0xa3, 0xf7);
const PADDING_COLOR = TextColor.rgb(0x7e, 0xe0, 0x8a);
const GAP_COLOR = TextColor.rgb(0xc8, 0x78, 0xff);
const DROP_COLOR = TextColor.rgb(0xff, 0xe0, 0x66);
const THIN = 1;
const THICK = 2;
const HANDLE_SIZE_UNITS = 1;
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

export function drawUiViewOverlay(lines: UiLines, placement: UiScreenPlacement | undefined, overlay: UiViewOverlay | undefined, rootScale: number): void {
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
        const half = HANDLE_SIZE_UNITS * HALF;
        pen.box({x: handle.center.x - half, y: handle.center.y - half, width: HANDLE_SIZE_UNITS, height: HANDLE_SIZE_UNITS}, lit ? HOVER_COLOR : HANDLE_COLOR, THIN);
    }
    const drop = overlay.dropIndicator;
    if (drop !== undefined) pen.segment(drop.from, drop.to, DROP_COLOR, THICK);
}

export class EditorAppUiViewOverlaySystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppUiView, UiLines]);
    private readonly _drawn = new UiLines();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppUiViewSystem, EditorAppUiViewInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(EditorAppProject).uiView;
        const controller = state.controller;
        drawUiViewOverlay(this._drawn, controller?.placement(), controller?.overlay(), state.rootScale);
        this._views.stream(LINES_COMPONENTS).consume(({lines}) => {
            if (sameLines(lines, this._drawn)) return Unchanged;
            copyLines(lines, this._drawn);
            return undefined;
        });
    }
}
