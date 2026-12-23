import type {PointerButton} from "../../engine/input/pointerButton";
import type {EditorUiBox, EditorUiViewInfo} from "../editorProtocol";
import type {EditorWorkspace} from "../model/editorWorkspace";
import type {SceneViewModifiers} from "../model/sceneViewGestures";
import {UiViewController} from "../model/uiViewController";
import type {UiViewGuides, UiViewMetrics, UiViewOverlay} from "../model/uiViewController";
import type {UiResizeHandle} from "../model/uiViewGeometry";
import type {UiScreenPlacement, UiViewExtent} from "../model/uiViewPlacement";
import type {ScreenPoint} from "../model/viewProjection";
import {UI_FRAMES_HOOK, UI_PRIMARY_BOX_HOOK, UI_PRIMARY_BOX_SEPARATOR, UI_ZOOM_HOOK} from "../project/editorUiHooks";
import {capturePointer, hasCommandModifier, releasePointer, visualScaleOf} from "./dom";

export const UI_HANDLE_REACH_PX = 6;
export const UI_CLICK_SLOP_PX = 4;
export const UI_ZOOM_STEP = 1.25;
export const MIN_UI_ZOOM = 0.1;
export const MAX_UI_ZOOM = 16;
export const WHEEL_PIXELS_PER_NOTCH = 100;
export const WHEEL_LINES_PER_NOTCH = 3;

const DOM_UI_METRICS: UiViewMetrics = {handleReach: UI_HANDLE_REACH_PX, clickSlop: UI_CLICK_SLOP_PX};
const WHEEL_DELTA_LINES = 1;
const WHEEL_DELTA_PAGES = 2;
const SCREEN_OUTLINE_COLOR = "#8a96a8";
const SELECTION_COLOR = "#ffb347";
const HANDLE_COLOR = "#d8dee9";
const HOVER_COLOR = "#ffe066";
const CONTENT_COLOR = "#4fa3f7";
const PADDING_FILL = "rgba(126, 224, 138, 0.22)";
const GAP_FILL = "rgba(200, 120, 255, 0.28)";
const OWN_PADDING_FILL = "rgba(126, 224, 138, 0.12)";
const OWN_GAP_FILL = "rgba(200, 120, 255, 0.16)";
const DROP_COLOR = "#ffe066";
const OUTLINE_WIDTH_PX = 1;
const PRIMARY_OUTLINE_WIDTH_PX = 2;
const DROP_WIDTH_PX = 3;
const HANDLE_SIZE_PX = 6;
const CONTENT_DASH: readonly number[] = [4, 3];
const SOLID: readonly number[] = [];
const HALF = 0.5;
const UNIT_RATIO = 1;
const INTERACTIVE_CLASS = "interactive";
const POINTER_UP = "pointerup";
const CANCEL_KEY = "Escape";
const CANVAS_SELECTOR = "canvas";
const NOT_DISPLAYED = "none";
const FRACTION_DIGITS = 4;

export interface UiViewParts {
    readonly panel: HTMLElement;
    readonly stage: HTMLElement;
    readonly screen: HTMLElement;
    readonly viewport: HTMLElement;
    readonly overlay: HTMLCanvasElement;
}

export interface UiViewOptions {
    activated(): void;
}

function wheelNotches(event: WheelEvent): number {
    if (event.deltaMode === WHEEL_DELTA_LINES) return -event.deltaY / WHEEL_LINES_PER_NOTCH;
    if (event.deltaMode === WHEEL_DELTA_PAGES) return -event.deltaY;
    return -event.deltaY / WHEEL_PIXELS_PER_NOTCH;
}

function modifiersOf(event: {readonly ctrlKey: boolean, readonly metaKey: boolean, readonly shiftKey: boolean, readonly altKey: boolean}): SceneViewModifiers {
    return {command: hasCommandModifier(event), shift: event.shiftKey, alt: event.altKey};
}

function zoomAfter(zoom: number, notches: number): number {
    return Math.min(MAX_UI_ZOOM, Math.max(MIN_UI_ZOOM, zoom * UI_ZOOM_STEP ** notches));
}

function fractionText(value: number): string {
    return value.toFixed(FRACTION_DIGITS);
}

export class UiView {
    private readonly controller: UiViewController;
    private frameHandle: number | undefined;
    private frameWindow: Window | undefined;
    private shownTransform = "";
    private shown = false;
    private disposed = false;

    public constructor(private readonly parts: UiViewParts, workspace: EditorWorkspace, private readonly options: UiViewOptions) {
        this.controller = new UiViewController(workspace, {
            metrics: DOM_UI_METRICS,
            panel: () => this.panelExtent(),
            frame: () => this.frameExtent(),
            zoomAfter,
            initialZoom: fitting => Math.min(UNIT_RATIO, fitting),
            zoomFitting: fitting => fitting,
            nowMs: () => performance.now(),
            infoShown: info => this.showInfoHooks(info),
        });
        const overlay = parts.overlay;
        overlay.tabIndex = 0;
        overlay.setAttribute("aria-label", "UI view");
        overlay.addEventListener("focus", () => options.activated());
        overlay.addEventListener("pointerdown", event => this.onPointerDown(event));
        overlay.addEventListener("pointermove", event => this.controller.pointerMove(this.pointOf(event)));
        overlay.addEventListener("pointerup", event => this.onPointerUp(event));
        overlay.addEventListener("pointercancel", event => this.onPointerUp(event));
        overlay.addEventListener("wheel", event => this.onWheel(event), {passive: false});
        overlay.addEventListener("contextmenu", event => event.preventDefault());
        overlay.addEventListener("keydown", event => this.onKeyDown(event));
    }

    public get busy(): boolean {
        return this.controller.busy;
    }

    public dispose(): void {
        this.disposed = true;
        this.controller.dispose();
        this.cancelFrame();
    }

    public setShown(shown: boolean): void {
        if (this.disposed || shown === this.shown) return;
        this.shown = shown;
        this.cancelFrame();
        if (!shown) this.controller.cancel();
        else this.requestFrame();
    }

    public relocated(): void {
        if (this.disposed || !this.shown || this.window() === this.frameWindow) return;
        this.cancelFrame();
        this.requestFrame();
    }

    public resetView(): void {
        this.controller.resetView();
    }

    private window(): (Window & typeof globalThis) | null {
        return this.parts.overlay.ownerDocument.defaultView;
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

    private readonly frame = (): void => {
        this.requestFrame();
        const active = this.controller.active;
        this.parts.overlay.classList.toggle(INTERACTIVE_CLASS, active);
        if (active) this.controller.tick();
        const placement = this.controller.placement();
        this.place(placement);
        this.draw(placement);
    };

    private panelExtent(): UiViewExtent {
        const stage = this.parts.stage;
        return {width: stage.clientWidth, height: stage.clientHeight};
    }

    private frameExtent(): UiViewExtent | undefined {
        const canvas = [...this.parts.viewport.querySelectorAll(CANVAS_SELECTOR)].find(candidate => candidate.style.display !== NOT_DISPLAYED);
        return canvas === undefined ? undefined : {width: canvas.offsetWidth, height: canvas.offsetHeight};
    }

    private place(placement: UiScreenPlacement | undefined): void {
        const transform = placement === undefined ? "" : `translate(${placement.left}px, ${placement.top}px) scale(${placement.zoom})`;
        if (transform === this.shownTransform) return;
        this.shownTransform = transform;
        this.parts.screen.style.transform = transform;
        this.parts.overlay.setAttribute(UI_ZOOM_HOOK, placement === undefined ? "" : String(placement.zoom));
    }

    private showInfoHooks(info: EditorUiViewInfo): void {
        if (info.presentedFrames !== undefined) this.parts.overlay.setAttribute(UI_FRAMES_HOOK, String(info.presentedFrames));
    }

    private pointOf(event: {readonly clientX: number, readonly clientY: number}): ScreenPoint {
        const overlay = this.parts.overlay;
        const bounds = overlay.getBoundingClientRect();
        const visualScale = visualScaleOf(overlay);
        return {x: (event.clientX - bounds.left) / visualScale, y: (event.clientY - bounds.top) / visualScale};
    }

    private onPointerDown(event: PointerEvent): void {
        if (!this.controller.active) return;
        this.options.activated();
        this.parts.overlay.focus();
        capturePointer(this.parts.overlay, event.pointerId);
        event.preventDefault();
        this.controller.pointerDown(this.pointOf(event), event.button as PointerButton, modifiersOf(event));
    }

    private onPointerUp(event: PointerEvent): void {
        releasePointer(this.parts.overlay, event.pointerId);
        this.controller.pointerUp(event.type !== POINTER_UP);
    }

    private onWheel(event: WheelEvent): void {
        if (!this.controller.active) return;
        event.preventDefault();
        this.controller.wheel(wheelNotches(event), this.pointOf(event));
    }

    private onKeyDown(event: KeyboardEvent): void {
        if (event.key !== CANCEL_KEY || !this.controller.busy) return;
        event.preventDefault();
        event.stopPropagation();
        this.controller.cancel();
    }

    private draw(placement: UiScreenPlacement | undefined): void {
        const canvas = this.parts.overlay;
        const ratio = this.window()?.devicePixelRatio || UNIT_RATIO;
        const width = Math.max(UNIT_RATIO, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(UNIT_RATIO, Math.round(canvas.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const context = canvas.getContext("2d");
        if (context === null) return;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        if (placement === undefined) return;
        context.setLineDash(SOLID);
        context.lineWidth = OUTLINE_WIDTH_PX;
        context.strokeStyle = SCREEN_OUTLINE_COLOR;
        context.strokeRect(placement.left - HALF * OUTLINE_WIDTH_PX, placement.top - HALF * OUTLINE_WIDTH_PX, placement.width + OUTLINE_WIDTH_PX, placement.height + OUTLINE_WIDTH_PX);
        const overlay = this.controller.overlay();
        this.showPrimaryBox(overlay);
        if (overlay === undefined) return;
        this.drawGuides(context, overlay.parent, PADDING_FILL, GAP_FILL, CONTENT_COLOR);
        this.drawGuides(context, overlay.own, OWN_PADDING_FILL, OWN_GAP_FILL, undefined);
        for (const shape of overlay.selected) {
            context.setLineDash(SOLID);
            context.lineWidth = shape.primary ? PRIMARY_OUTLINE_WIDTH_PX : OUTLINE_WIDTH_PX;
            context.strokeStyle = SELECTION_COLOR;
            context.strokeRect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height);
        }
        for (const handle of overlay.handles) this.drawHandle(context, handle, overlay);
        const drop = overlay.dropIndicator;
        if (drop !== undefined) {
            context.strokeStyle = DROP_COLOR;
            context.lineWidth = DROP_WIDTH_PX;
            context.beginPath();
            context.moveTo(drop.from.x, drop.from.y);
            context.lineTo(drop.to.x, drop.to.y);
            context.stroke();
        }
    }

    private drawGuides(context: CanvasRenderingContext2D, guides: UiViewGuides | undefined, paddingFill: string, gapFill: string, contentColorOrNone: string | undefined): void {
        if (guides === undefined) return;
        context.fillStyle = paddingFill;
        for (const band of guides.padding) context.fillRect(band.x, band.y, band.width, band.height);
        context.fillStyle = gapFill;
        for (const gap of guides.gaps) context.fillRect(gap.x, gap.y, gap.width, gap.height);
        if (contentColorOrNone === undefined) return;
        context.setLineDash(CONTENT_DASH);
        context.lineWidth = OUTLINE_WIDTH_PX;
        context.strokeStyle = contentColorOrNone;
        const content = guides.content;
        context.strokeRect(content.x, content.y, content.width, content.height);
        context.setLineDash(SOLID);
    }

    private drawHandle(context: CanvasRenderingContext2D, handle: UiResizeHandle, overlay: UiViewOverlay): void {
        const highlighted = overlay.highlighted !== undefined && overlay.highlighted.horizontal === handle.horizontal && overlay.highlighted.vertical === handle.vertical;
        context.fillStyle = highlighted ? HOVER_COLOR : HANDLE_COLOR;
        context.fillRect(handle.center.x - HANDLE_SIZE_PX * HALF, handle.center.y - HANDLE_SIZE_PX * HALF, HANDLE_SIZE_PX, HANDLE_SIZE_PX);
        context.strokeStyle = SELECTION_COLOR;
        context.lineWidth = OUTLINE_WIDTH_PX;
        context.strokeRect(handle.center.x - HANDLE_SIZE_PX * HALF, handle.center.y - HANDLE_SIZE_PX * HALF, HANDLE_SIZE_PX, HANDLE_SIZE_PX);
    }

    private showPrimaryBox(overlay: UiViewOverlay | undefined): void {
        const element = this.parts.overlay;
        const primary = overlay?.selected.find(shape => shape.primary)?.rect;
        const width = element.clientWidth, height = element.clientHeight;
        element.setAttribute(UI_PRIMARY_BOX_HOOK, primary === undefined || !(width > 0) || !(height > 0) ? "" : this.fractionsOf(primary, width, height));
    }

    private fractionsOf(box: EditorUiBox, width: number, height: number): string {
        return [box.x / width, box.y / height, (box.x + box.width) / width, (box.y + box.height) / height].map(fractionText).join(UI_PRIMARY_BOX_SEPARATOR);
    }
}
