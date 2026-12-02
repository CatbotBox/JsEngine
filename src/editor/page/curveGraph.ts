import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {CURVE_KEY_POINTS_HOOK, CURVE_PRESET_HOOK} from "../project/editorUiHooks";
import {
    CURVE_END_TIME,
    CURVE_END_VALUE,
    CURVE_PRESETS,
    CURVE_START_TIME,
    CURVE_START_VALUE,
    curveGraphGeometry,
    curveSamplePointsPx,
    hitTestCurveGraph,
    keyPointFractionsText,
    keyPointPx,
    LINKED_TANGENTS,
    sameCurveKeys,
    SINGLE_TANGENT,
    tangentHandlePointPx,
    tangentSidesOf,
    timeToXPx,
    valueToYPx,
    withKeyAdded,
    withKeyMoved,
    withoutKey,
    withTangentFromHandle,
    xPxToTime,
    yPxToValue,
} from "../model/curveEditing";
import type {CurveGraphGeometry, CurveGraphHit, CurveGraphPoint, CurvePreset} from "../model/curveEditing";
import {capturePointer, createButton, createElement, releasePointer, visualScaleOf} from "./dom";
import {gestureKey, SCRUB_START_THRESHOLD_PX} from "./fieldEditorBase";
import {FollowedElementSize} from "./followedElementSize";

export interface CurveGraphEdits {
    dragged(keys: readonly EaseCurveKey[], gesture: string): void;

    dragEnded(keys: readonly EaseCurveKey[], gesture: string, label: string): void;

    replaced(keys: readonly EaseCurveKey[], label: string): void;
}

export const MOVE_KEY_LABEL = "Move Curve Key";
export const EDIT_TANGENT_LABEL = "Edit Curve Tangent";
export const ADD_KEY_LABEL = "Add Curve Key";
export const DELETE_KEY_LABEL = "Delete Curve Key";
export const CURVE_GRAPH_HINT = "Drag a key to move it and a handle to set its tangents (Shift: one side only); double-click to add a key; Delete removes the selected key";

const GRAPH_CLASS = "curve-graph";
const CANVAS_CLASS = "curve-canvas";
const PRESETS_CLASS = "curve-presets";
const PRESET_BUTTON_CLASS = "curve-preset";
const PRIMARY_BUTTON = 0;
const DELETE_KEYS: ReadonlySet<string> = new Set(["Delete", "Backspace"]);
const FOCUSABLE = 0;
const NOT_FOCUSABLE = -1;
const DEFAULT_PIXEL_RATIO = 1;
const MIN_BACKING_SIZE_PX = 1;
const NEXT_TASK_DELAY_MS = 0;
const MIN_DRAWN_KEYS = 1;
const FIRST_SAMPLE_INDEX = 0;
const ARC_START_RADIANS = 0;
const FULL_CIRCLE_RADIANS = Math.PI * 2;
const GUIDE_COLOR = "#2f3d52";
const CURVE_COLOR = "#4fa3f7";
const READ_ONLY_CURVE_COLOR = "#8a96a8";
const KEY_COLOR = "#d8dee9";
const SELECTED_KEY_COLOR = "#ffb347";
const HANDLE_COLOR = "#ffd166";
const GUIDE_WIDTH_PX = 1;
const CURVE_WIDTH_PX = 2;
const HANDLE_LINE_WIDTH_PX = 1;
const KEY_RADIUS_PX = 4;
const HANDLE_RADIUS_PX = 3;
const GUIDE_DASH_PX: readonly number[] = [3, 3];
const SOLID_LINE: readonly number[] = [];
const GUIDE_VALUES: readonly number[] = [CURVE_START_VALUE, CURVE_END_VALUE];
const GUIDE_TIMES: readonly number[] = [CURVE_START_TIME, CURVE_END_TIME];
const NO_KEYS: readonly EaseCurveKey[] = [];
const SCROLL_FREE_FOCUS: FocusOptions = {preventScroll: true};

interface CurveDrag {
    readonly pointerId: number;
    readonly hit: CurveGraphHit;
    readonly geometry: CurveGraphGeometry;
    readonly startKeys: readonly EaseCurveKey[];
    readonly startPoint: CurveGraphPoint;
    readonly gesture: string;
    moved: boolean;
}

function presetLabel(preset: CurvePreset): string {
    return `Apply ${preset.name} Curve`;
}

export class CurveGraph {
    public readonly element: HTMLElement;
    private readonly canvas: HTMLCanvasElement;
    private readonly presets: HTMLElement;
    private keys: readonly EaseCurveKey[] = NO_KEYS;
    private editable = false;
    private selected: number | undefined;
    private drag: CurveDrag | undefined;
    private size: FollowedElementSize | undefined;
    private drawQueued = false;
    private painted = false;

    public constructor(document: Document, private readonly edits: CurveGraphEdits, ariaLabel: string) {
        this.element = createElement(document, "div", GRAPH_CLASS);
        this.canvas = createElement(document, "canvas", CANVAS_CLASS);
        this.canvas.setAttribute("role", "img");
        this.canvas.setAttribute("aria-label", ariaLabel);
        this.canvas.title = CURVE_GRAPH_HINT;
        this.canvas.tabIndex = NOT_FOCUSABLE;
        this.canvas.addEventListener("pointerdown", event => this.pointerDown(event));
        this.canvas.addEventListener("pointermove", event => this.pointerMove(event));
        this.canvas.addEventListener("pointerup", event => this.pointerUp(event));
        this.canvas.addEventListener("pointercancel", event => this.pointerUp(event));
        this.canvas.addEventListener("lostpointercapture", () => this.finishDrag());
        this.canvas.addEventListener("dblclick", event => this.doubleClick(event));
        this.canvas.addEventListener("keydown", event => this.keyDown(event));
        this.presets = createElement(document, "div", PRESETS_CLASS);
        for (const preset of CURVE_PRESETS) {
            const button = createButton(document, {
                className: PRESET_BUTTON_CLASS,
                text: preset.name,
                title: `Replace the curve with the ${preset.name} preset`,
                onClick: () => this.applyPreset(preset),
            });
            button.setAttribute(CURVE_PRESET_HOOK, preset.name);
            this.presets.append(button);
        }
        this.element.append(this.canvas, this.presets);
    }

    public get dragging(): boolean {
        return this.drag !== undefined;
    }

    public show(keys: readonly EaseCurveKey[], editable: boolean): void {
        if (this.drag !== undefined) return;
        const changed = editable !== this.editable || !sameCurveKeys(keys, this.keys);
        this.keys = keys;
        this.editable = editable;
        if (!editable || (this.selected !== undefined && this.selected >= keys.length)) this.selected = undefined;
        this.presets.hidden = !editable;
        this.canvas.tabIndex = editable ? FOCUSABLE : NOT_FOCUSABLE;
        if (changed || !this.painted) this.drawSoon();
    }

    private geometry(): CurveGraphGeometry | undefined {
        if (this.drag !== undefined) return this.drag.geometry;
        const widthPx = this.canvas.clientWidth, heightPx = this.canvas.clientHeight;
        if (!(widthPx > 0 && heightPx > 0) || this.keys.length < MIN_DRAWN_KEYS) return undefined;
        return curveGraphGeometry(this.keys, widthPx, heightPx);
    }

    private pointOf(event: {readonly clientX: number, readonly clientY: number}): CurveGraphPoint {
        const bounds = this.canvas.getBoundingClientRect();
        const visualScale = visualScaleOf(this.canvas);
        return {xPx: (event.clientX - bounds.left) / visualScale, yPx: (event.clientY - bounds.top) / visualScale};
    }

    private pointerDown(event: PointerEvent): void {
        if (event.button !== PRIMARY_BUTTON || !this.editable) return;
        const geometry = this.geometry();
        if (geometry === undefined) return;
        event.preventDefault();
        this.canvas.focus(SCROLL_FREE_FOCUS);
        const point = this.pointOf(event);
        const hit = hitTestCurveGraph(geometry, this.keys, this.selected, point);
        this.selected = hit?.index;
        if (hit !== undefined) {
            capturePointer(this.canvas, event.pointerId);
            this.drag = {pointerId: event.pointerId, hit, geometry, startKeys: this.keys, startPoint: point, gesture: gestureKey("curve"), moved: false};
        }
        this.draw();
    }

    private pointerMove(event: PointerEvent): void {
        const drag = this.drag;
        if (drag === undefined || drag.pointerId !== event.pointerId) {
            if (!this.painted) this.draw();
            return;
        }
        const point = this.pointOf(event);
        if (!drag.moved && Math.hypot(point.xPx - drag.startPoint.xPx, point.yPx - drag.startPoint.yPx) < SCRUB_START_THRESHOLD_PX) return;
        drag.moved = true;
        const keys = this.draggedKeys(drag, point, event.shiftKey);
        if (sameCurveKeys(keys, this.keys)) return;
        this.keys = keys;
        this.draw();
        this.edits.dragged(keys, drag.gesture);
    }

    private pointerUp(event: PointerEvent): void {
        if (this.drag === undefined || this.drag.pointerId !== event.pointerId) return;
        this.finishDrag();
        releasePointer(this.canvas, event.pointerId);
    }

    private finishDrag(): void {
        const drag = this.drag;
        if (drag === undefined) return;
        this.drag = undefined;
        if (drag.moved) this.edits.dragEnded(this.keys, drag.gesture, drag.hit.kind === "key" ? MOVE_KEY_LABEL : EDIT_TANGENT_LABEL);
        this.draw();
    }

    private draggedKeys(drag: CurveDrag, point: CurveGraphPoint, oneSide: boolean): readonly EaseCurveKey[] {
        const {geometry, hit, startKeys, startPoint} = drag;
        const key = startKeys[hit.index];
        if (hit.kind === "key") {
            const time = key.time + xPxToTime(geometry, point.xPx) - xPxToTime(geometry, startPoint.xPx);
            const value = key.value + yPxToValue(geometry, point.yPx) - yPxToValue(geometry, startPoint.yPx);
            return withKeyMoved(startKeys, hit.index, time, value);
        }
        const handle = tangentHandlePointPx(geometry, key, hit.side);
        const target = {xPx: handle.xPx + point.xPx - startPoint.xPx, yPx: handle.yPx + point.yPx - startPoint.yPx};
        return withTangentFromHandle(geometry, startKeys, hit.index, hit.side, target, oneSide ? SINGLE_TANGENT : LINKED_TANGENTS);
    }

    private doubleClick(event: MouseEvent): void {
        if (!this.editable || this.drag !== undefined) return;
        const geometry = this.geometry();
        if (geometry === undefined) return;
        const point = this.pointOf(event);
        if (hitTestCurveGraph(geometry, this.keys, this.selected, point) !== undefined) return;
        const added = withKeyAdded(this.keys, xPxToTime(geometry, point.xPx));
        if (added !== undefined) this.replace(added.keys, ADD_KEY_LABEL, added.index);
    }

    private keyDown(event: KeyboardEvent): void {
        if (!DELETE_KEYS.has(event.key) || !this.editable || this.selected === undefined || this.drag !== undefined) return;
        event.preventDefault();
        event.stopPropagation();
        const remaining = withoutKey(this.keys, this.selected);
        if (remaining !== undefined) this.replace(remaining, DELETE_KEY_LABEL, undefined);
    }

    private applyPreset(preset: CurvePreset): void {
        if (!this.editable || this.drag !== undefined || sameCurveKeys(preset.keys, this.keys)) return;
        this.replace(preset.keys, presetLabel(preset), undefined);
    }

    private replace(keys: readonly EaseCurveKey[], label: string, selected: number | undefined): void {
        this.keys = keys;
        this.selected = selected;
        this.draw();
        this.edits.replaced(keys, label);
    }

    private followSize(): void {
        if (this.size !== undefined) {
            this.size.follow();
            return;
        }
        if (this.canvas.isConnected) this.size = new FollowedElementSize(this.canvas, () => this.sizeChanged());
    }

    private sizeChanged(): void {
        if (this.canvas.isConnected) {
            this.draw();
            return;
        }
        this.size?.dispose();
        this.size = undefined;
    }

    private drawSoon(): void {
        if (this.draw() || this.drawQueued) return;
        this.drawQueued = true;
        queueMicrotask(() => {
            if (this.draw()) {
                this.drawQueued = false;
                return;
            }
            const window = this.canvas.ownerDocument.defaultView;
            if (window === null || typeof window.setTimeout !== "function") {
                this.drawQueued = false;
                return;
            }
            window.setTimeout(() => {
                this.drawQueued = false;
                this.draw();
            }, NEXT_TASK_DELAY_MS);
        });
    }

    private draw(): boolean {
        this.followSize();
        const canvas = this.canvas;
        const widthPx = canvas.clientWidth, heightPx = canvas.clientHeight;
        if (!(widthPx > 0 && heightPx > 0) || this.keys.length < MIN_DRAWN_KEYS) return false;
        const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio || DEFAULT_PIXEL_RATIO;
        const backingWidth = Math.max(MIN_BACKING_SIZE_PX, Math.round(widthPx * ratio));
        const backingHeight = Math.max(MIN_BACKING_SIZE_PX, Math.round(heightPx * ratio));
        if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
            canvas.width = backingWidth;
            canvas.height = backingHeight;
        }
        const context = canvas.getContext("2d");
        if (context === null) return false;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, widthPx, heightPx);
        const geometry = this.drag?.geometry ?? curveGraphGeometry(this.keys, widthPx, heightPx);
        this.drawGuides(context, geometry);
        this.drawCurve(context, geometry);
        this.drawHandles(context, geometry);
        this.drawKeys(context, geometry);
        canvas.setAttribute(CURVE_KEY_POINTS_HOOK, keyPointFractionsText(geometry, this.keys));
        this.painted = true;
        return true;
    }

    private drawGuides(context: CanvasRenderingContext2D, geometry: CurveGraphGeometry): void {
        context.strokeStyle = GUIDE_COLOR;
        context.lineWidth = GUIDE_WIDTH_PX;
        context.setLineDash(GUIDE_DASH_PX);
        context.beginPath();
        const left = timeToXPx(geometry, CURVE_START_TIME), right = timeToXPx(geometry, CURVE_END_TIME);
        for (const value of GUIDE_VALUES) {
            const yPx = valueToYPx(geometry, value);
            context.moveTo(left, yPx);
            context.lineTo(right, yPx);
        }
        const top = valueToYPx(geometry, geometry.valueRange.max), bottom = valueToYPx(geometry, geometry.valueRange.min);
        for (const time of GUIDE_TIMES) {
            const xPx = timeToXPx(geometry, time);
            context.moveTo(xPx, top);
            context.lineTo(xPx, bottom);
        }
        context.stroke();
        context.setLineDash(SOLID_LINE);
    }

    private drawCurve(context: CanvasRenderingContext2D, geometry: CurveGraphGeometry): void {
        context.strokeStyle = this.editable ? CURVE_COLOR : READ_ONLY_CURVE_COLOR;
        context.lineWidth = CURVE_WIDTH_PX;
        context.beginPath();
        curveSamplePointsPx(geometry, this.keys).forEach((point, index) => {
            if (index === FIRST_SAMPLE_INDEX) context.moveTo(point.xPx, point.yPx);
            else context.lineTo(point.xPx, point.yPx);
        });
        context.stroke();
    }

    private drawHandles(context: CanvasRenderingContext2D, geometry: CurveGraphGeometry): void {
        const index = this.selected;
        const key = index === undefined ? undefined : this.keys[index];
        if (index === undefined || key === undefined) return;
        const origin = keyPointPx(geometry, key);
        context.strokeStyle = HANDLE_COLOR;
        context.fillStyle = HANDLE_COLOR;
        context.lineWidth = HANDLE_LINE_WIDTH_PX;
        for (const side of tangentSidesOf(this.keys.length, index)) {
            const handle = tangentHandlePointPx(geometry, key, side);
            context.beginPath();
            context.moveTo(origin.xPx, origin.yPx);
            context.lineTo(handle.xPx, handle.yPx);
            context.stroke();
            context.beginPath();
            context.arc(handle.xPx, handle.yPx, HANDLE_RADIUS_PX, ARC_START_RADIANS, FULL_CIRCLE_RADIANS);
            context.fill();
        }
    }

    private drawKeys(context: CanvasRenderingContext2D, geometry: CurveGraphGeometry): void {
        this.keys.forEach((key, index) => {
            const point = keyPointPx(geometry, key);
            context.fillStyle = index === this.selected ? SELECTED_KEY_COLOR : KEY_COLOR;
            context.beginPath();
            context.arc(point.xPx, point.yPx, KEY_RADIUS_PX, ARC_START_RADIANS, FULL_CIRCLE_RADIANS);
            context.fill();
        });
    }
}
