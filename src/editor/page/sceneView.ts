import type {PointerButton} from "../../engine/input/pointerButton";
import type {EditorViewInfo} from "../editorProtocol";
import {capturePointer, hasCommandModifier, releasePointer, visualScaleOf} from "./dom";
import {colliderWireframe} from "../model/colliderGizmos";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {isAssetKind} from "../model/projectFiles";
import type {SceneGizmoHandle, SceneGizmoMetrics} from "../model/sceneGizmos";
import {sameGizmoHandle} from "../model/sceneGizmos";
import {selectedBoundsOf, selectedCollidersOf} from "../model/sceneSelectionShapes";
import {SceneViewController} from "../model/sceneViewController";
import type {SceneOverlayState} from "../model/sceneViewController";
import type {SceneViewModifiers} from "../model/sceneViewGestures";
import {SCENE_BOUNDS_HOOK, SCENE_CAMERA_HOOK, SCENE_FRAMES_HOOK, SCENE_INFO_SOURCE_HOOK, SCENE_VIEWS_HOOK, SCENE_VIEWS_SEPARATOR} from "../project/editorUiHooks";
import type {SceneViewId} from "../project/dockPanelIds";
import {isInFront, layoutRectOf, overlayPointOf, overlayRectOf, overlayScaleOf, projectedBoundsRect, projectedBoxEdges, projectPoint, projectSegment} from "../model/viewProjection";
import type {OverlayScale, ScreenPoint} from "../model/viewProjection";
import {LocalEditorStorage} from "./localEditorStorage";
import {MS_PER_SECOND} from "../../engine/math/units";

export const CLICK_SLOP_PX = 4;
export const HANDLE_LENGTH_PX = 72;
export const HANDLE_HIT_PX = 7;
export const HANDLE_END_SIZE_PX = 8;
export const ROTATE_RING_RADIUS_PX = 64;
export const WHEEL_PIXELS_PER_NOTCH = 100;
export const WHEEL_LINES_PER_NOTCH = 3;
export const POINT_MARKER_RADIUS_PX = 5;

const DOM_GIZMO_METRICS: SceneGizmoMetrics = {handleLength: HANDLE_LENGTH_PX, hitDistance: HANDLE_HIT_PX, endSize: HANDLE_END_SIZE_PX, ringRadius: ROTATE_RING_RADIUS_PX, clickSlop: CLICK_SLOP_PX};
const WHEEL_DELTA_LINES = 1;
const WHEEL_DELTA_PAGES = 2;
const AXIS_COLORS = ["#ff5f57", "#5ad65a", "#4fa3f7"];
const SELECTION_COLOR = "#ffb347";
const HOVER_COLOR = "#ffe066";
const RING_COLOR = "#ffd166";
const CENTER_COLOR = "#d8dee9";
const MESSAGE_COLOR = "#8a96a8";
const MESSAGE_FONT = "13px system-ui, sans-serif";
const MESSAGE_MARGIN_PX = 10;
const LINE_WIDTH_PX = 2;
const OUTLINE_WIDTH_PX = 1.5;
const COLLIDER_COLOR = "#7ee08a";
const TRIGGER_COLOR = "#6fc8e8";
const COLLIDER_LINE_WIDTH_PX = 1;
const INTERACTIVE_CLASS = "interactive";
const PICKING_CLASS = "picking-entity";
const POINTER_UP = "pointerup";

export interface SceneViewOptions {
    readonly view: SceneViewId;
    readonly pageDocument: Document;

    activated(): void;

    isFocusTarget(): boolean;
}

function wheelNotches(event: WheelEvent): number {
    if (event.deltaMode === WHEEL_DELTA_LINES) return -event.deltaY / WHEEL_LINES_PER_NOTCH;
    if (event.deltaMode === WHEEL_DELTA_PAGES) return -event.deltaY;
    return -event.deltaY / WHEEL_PIXELS_PER_NOTCH;
}

function modifiersOf(event: {readonly ctrlKey: boolean, readonly metaKey: boolean, readonly shiftKey: boolean, readonly altKey: boolean}): SceneViewModifiers {
    return {command: hasCommandModifier(event), shift: event.shiftKey, alt: event.altKey};
}

export class SceneView {
    private readonly controller: SceneViewController;
    private lastFrameMs: number | undefined;
    private frameHandle: number | undefined;
    private frameWindow: Window | undefined;
    private disposed = false;
    private shown = false;
    private wasActive = false;

    public constructor(
        stage: HTMLElement,
        private readonly viewport: HTMLElement,
        private readonly overlay: HTMLCanvasElement,
        private readonly workspace: EditorWorkspace,
        private readonly options: SceneViewOptions,
    ) {
        this.controller = new SceneViewController(workspace, {
            view: options.view,
            metrics: DOM_GIZMO_METRICS,
            storage: new LocalEditorStorage(options.pageDocument.defaultView),
            overlayScale: info => this.overlayScale(info),
            nowMs: () => performance.now(),
            cameraChanged: text => overlay.setAttribute(SCENE_CAMERA_HOOK, text),
            viewAdopted: info => this.showViewHooks(info),
            infoShown: (source, info) => {
                overlay.setAttribute(SCENE_INFO_SOURCE_HOOK, source);
                overlay.setAttribute(SCENE_BOUNDS_HOOK, String(info.bounds.length));
            },
        });
        overlay.tabIndex = 0;
        overlay.setAttribute("aria-label", "Scene view");
        overlay.addEventListener("focus", () => options.activated());
        overlay.addEventListener("pointerdown", event => this.onPointerDown(event));
        overlay.addEventListener("pointermove", event => this.controller.pointerMove(this.pointOf(event), modifiersOf(event)));
        overlay.addEventListener("pointerup", event => this.onPointerUp(event));
        overlay.addEventListener("pointercancel", event => this.onPointerUp(event));
        overlay.addEventListener("wheel", event => this.onWheel(event), {passive: false});
        overlay.addEventListener("contextmenu", event => event.preventDefault());
        overlay.addEventListener("keydown", event => this.onKeyDown(event));
        overlay.addEventListener("keyup", event => this.controller.keyUp(event.key.toLowerCase(), event.shiftKey));
        overlay.addEventListener("blur", () => this.controller.blur());
        stage.addEventListener("dragover", event => this.onDragOver(event));
        stage.addEventListener("drop", event => this.onDrop(event));
        workspace.on("state", () => this.stateChanged());
        workspace.on("entityPick", () => this.overlay.classList.toggle(PICKING_CLASS, workspace.pickingEntity));
    }

    public get selectionRotated(): boolean {
        return this.controller.selectionRotated;
    }

    public get capturesKeys(): boolean {
        return this.controller.capturesKeys;
    }

    public dispose(): void {
        this.disposed = true;
        this.controller.dispose();
        this.cancelFrame();
    }

    public forgetCamera(): void {
        this.controller.forgetCamera();
    }

    public setShown(shown: boolean): void {
        if (this.disposed || shown === this.shown) return;
        this.shown = shown;
        this.cancelFrame();
        this.lastFrameMs = undefined;
        if (shown) this.requestFrame();
    }

    public relocated(): void {
        if (this.disposed || !this.shown || this.window() === this.frameWindow) return;
        this.cancelFrame();
        this.lastFrameMs = undefined;
        this.requestFrame();
    }

    public resendCamera(): void {
        this.controller.resendCamera();
    }

    public focusSelection(): Promise<void> {
        return this.controller.focusSelection();
    }

    private window(): (Window & typeof globalThis) | null {
        return this.overlay.ownerDocument.defaultView;
    }

    private requestFrame(): void {
        const window = this.window() ?? undefined;
        this.frameWindow = window;
        this.frameHandle = window?.requestAnimationFrame(this.frame);
    }

    private cancelFrame(): void {
        const window = this.frameWindow;
        if (window !== undefined && this.frameHandle !== undefined && !window.closed) window.cancelAnimationFrame(this.frameHandle);
        this.frameWindow = undefined;
        this.frameHandle = undefined;
    }

    private stateChanged(): void {
        const active = this.controller.active;
        if (active === this.wasActive) return;
        this.overlay.classList.toggle(INTERACTIVE_CLASS, active);
        if (!active) this.controller.deactivate();
        else if (this.options.isFocusTarget()) this.overlay.focus();
        this.wasActive = active;
    }

    private readonly frame = (timeMs: number): void => {
        this.requestFrame();
        const elapsedSeconds = this.lastFrameMs === undefined ? 0 : (timeMs - this.lastFrameMs) / MS_PER_SECOND;
        this.lastFrameMs = timeMs;
        this.overlay.classList.toggle(INTERACTIVE_CLASS, this.controller.active);
        this.controller.tick(elapsedSeconds);
        this.draw();
    };

    private showViewHooks(info: EditorViewInfo): void {
        if (info.presentedFrames !== undefined) this.overlay.setAttribute(SCENE_FRAMES_HOOK, String(info.presentedFrames));
        this.overlay.setAttribute(SCENE_VIEWS_HOOK, info.sceneViews.join(SCENE_VIEWS_SEPARATOR));
    }

    private overlayScale(info: EditorViewInfo): OverlayScale | undefined {
        const canvas = this.viewport.querySelector("canvas");
        if (canvas === null) return undefined;
        const visualScale = visualScaleOf(this.overlay);
        return overlayScaleOf(info, layoutRectOf(canvas.getBoundingClientRect(), visualScale), layoutRectOf(this.overlay.getBoundingClientRect(), visualScale));
    }

    private pointOf(event: {readonly clientX: number, readonly clientY: number}): ScreenPoint {
        const bounds = this.overlay.getBoundingClientRect();
        const visualScale = visualScaleOf(this.overlay);
        return {x: (event.clientX - bounds.left) / visualScale, y: (event.clientY - bounds.top) / visualScale};
    }

    private onPointerDown(event: PointerEvent): void {
        if (!this.controller.active) return;
        this.options.activated();
        this.overlay.focus();
        capturePointer(this.overlay, event.pointerId);
        event.preventDefault();
        this.controller.pointerDown(this.pointOf(event), event.button as PointerButton, modifiersOf(event));
    }

    private onPointerUp(event: PointerEvent): void {
        releasePointer(this.overlay, event.pointerId);
        this.controller.pointerUp(event.type !== POINTER_UP);
    }

    private onWheel(event: WheelEvent): void {
        if (!this.controller.active) return;
        event.preventDefault();
        this.controller.wheel(wheelNotches(event));
    }

    private onKeyDown(event: KeyboardEvent): void {
        if (!this.controller.keyDown(event.key.toLowerCase(), event.shiftKey)) return;
        event.preventDefault();
        event.stopPropagation();
    }

    private onDragOver(event: DragEvent): void {
        const drag = this.workspace.drag;
        if (drag?.kind !== "asset" || !isAssetKind(drag.fileKind)) return;
        event.preventDefault();
        if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
    }

    private onDrop(event: DragEvent): void {
        const drag = this.workspace.drag;
        if (drag?.kind !== "asset" || !isAssetKind(drag.fileKind)) return;
        event.preventDefault();
        this.workspace.drag = undefined;
        void this.controller.dropAsset(drag.path, this.pointOf(event));
    }

    private draw(): void {
        const canvas = this.overlay;
        const ratio = this.window()?.devicePixelRatio || 1;
        const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const context = canvas.getContext("2d");
        if (context === null) return;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        const overlay = this.controller.overlay();
        if (overlay === undefined) {
            const problem = this.controller.problem;
            if (this.controller.active && problem !== undefined) this.drawMessage(context, problem);
            return;
        }
        this.drawOutlines(context, overlay.info, overlay.scale);
        this.drawColliders(context, overlay.info, overlay.scale);
        this.drawHandles(context, overlay);
    }

    private drawMessage(context: CanvasRenderingContext2D, text: string): void {
        context.fillStyle = MESSAGE_COLOR;
        context.font = MESSAGE_FONT;
        context.fillText(text, MESSAGE_MARGIN_PX, this.overlay.clientHeight - MESSAGE_MARGIN_PX);
    }

    private drawOutlines(context: CanvasRenderingContext2D, info: EditorViewInfo, scale: OverlayScale): void {
        context.strokeStyle = SELECTION_COLOR;
        context.lineWidth = OUTLINE_WIDTH_PX;
        for (const bounds of selectedBoundsOf(info, this.workspace.selection)) {
            const isPoint = bounds.min.every((value, index) => value === bounds.max[index]);
            if (isPoint) {
                const projected = projectPoint(info.worldToScreen, bounds.min);
                if (!isInFront(projected)) continue;
                const point = overlayPointOf(scale, projected);
                context.beginPath();
                context.moveTo(point.x, point.y - POINT_MARKER_RADIUS_PX);
                context.lineTo(point.x + POINT_MARKER_RADIUS_PX, point.y);
                context.lineTo(point.x, point.y + POINT_MARKER_RADIUS_PX);
                context.lineTo(point.x - POINT_MARKER_RADIUS_PX, point.y);
                context.closePath();
                context.stroke();
                continue;
            }
            if (info.projection === "orthographic") {
                const rect = projectedBoundsRect(info.worldToScreen, bounds.min, bounds.max);
                if (rect === undefined) continue;
                const outline = overlayRectOf(scale, rect);
                context.strokeRect(outline.left, outline.top, outline.right - outline.left, outline.bottom - outline.top);
                continue;
            }
            context.beginPath();
            for (const edge of projectedBoxEdges(info.worldToScreen, bounds.min, bounds.max)) {
                const from = overlayPointOf(scale, edge.from);
                const to = overlayPointOf(scale, edge.to);
                context.moveTo(from.x, from.y);
                context.lineTo(to.x, to.y);
            }
            context.stroke();
        }
    }

    private drawColliders(context: CanvasRenderingContext2D, info: EditorViewInfo, scale: OverlayScale): void {
        context.lineWidth = COLLIDER_LINE_WIDTH_PX;
        const workspace = this.workspace;
        for (const shape of selectedCollidersOf(info, {selection: workspace.selection, parentOf: entity => workspace.summaryOf(entity)?.parent})) {
            context.strokeStyle = shape.trigger ? TRIGGER_COLOR : COLLIDER_COLOR;
            context.beginPath();
            for (const [from, to] of colliderWireframe(shape, info)) {
                const segment = projectSegment(info.worldToScreen, from, to);
                if (segment === undefined) continue;
                const start = overlayPointOf(scale, segment.from);
                const end = overlayPointOf(scale, segment.to);
                context.moveTo(start.x, start.y);
                context.lineTo(end.x, end.y);
            }
            context.stroke();
        }
    }

    private drawHandles(context: CanvasRenderingContext2D, overlay: SceneOverlayState): void {
        const active = overlay.highlighted;
        context.lineWidth = LINE_WIDTH_PX;
        for (const handle of overlay.handles) this.drawHandle(context, handle, active !== undefined && sameGizmoHandle(handle, active));
    }

    private drawHandle(context: CanvasRenderingContext2D, handle: SceneGizmoHandle, highlighted: boolean): void {
        switch (handle.kind) {
            case "ring":
                context.strokeStyle = highlighted ? HOVER_COLOR : RING_COLOR;
                context.beginPath();
                context.arc(handle.center.x, handle.center.y, handle.radius, 0, Math.PI * 2);
                context.stroke();
                return;
            case "scaleCenter":
                context.fillStyle = highlighted ? HOVER_COLOR : CENTER_COLOR;
                context.fillRect(handle.center.x - HANDLE_END_SIZE_PX / 2, handle.center.y - HANDLE_END_SIZE_PX / 2, HANDLE_END_SIZE_PX, HANDLE_END_SIZE_PX);
                return;
            case "moveAxis":
            case "scaleAxis": {
                const color = highlighted ? HOVER_COLOR : AXIS_COLORS[handle.axisIndex];
                const {from, to} = handle.segment;
                context.strokeStyle = color;
                context.fillStyle = color;
                context.beginPath();
                context.moveTo(from.x, from.y);
                context.lineTo(to.x, to.y);
                context.stroke();
                if (handle.kind === "scaleAxis") {
                    context.fillRect(to.x - HANDLE_END_SIZE_PX / 2, to.y - HANDLE_END_SIZE_PX / 2, HANDLE_END_SIZE_PX, HANDLE_END_SIZE_PX);
                    return;
                }
                const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
                const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
                context.beginPath();
                context.moveTo(to.x + ux * HANDLE_END_SIZE_PX, to.y + uy * HANDLE_END_SIZE_PX);
                context.lineTo(to.x - uy * HANDLE_END_SIZE_PX / 2, to.y + ux * HANDLE_END_SIZE_PX / 2);
                context.lineTo(to.x + uy * HANDLE_END_SIZE_PX / 2, to.y - ux * HANDLE_END_SIZE_PX / 2);
                context.closePath();
                context.fill();
                return;
            }
        }
    }
}
