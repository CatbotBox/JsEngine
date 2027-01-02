import {NO_COVERED_SCREEN_EDGES, sameCoveredEdges} from "../../engine/rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import {layoutViewportSizeOf, stopNothing, watchElementSizes} from "./elementSizeWatch";
import {focusIsInEmbeddingPage} from "./embeddedFocus";
import {coveredContainerFractions, mountSafeAreaProbe} from "./safeAreaInsets";
import type {SafeAreaProbe} from "./safeAreaInsets";
import {STATUS_ELEMENT_ID, STATUS_ERROR_CLASS} from "./pageStatusElement";
import type {SurfaceSize} from "./worldWorkerProtocol";

const UNFOCUSED_CLASS = "terminal-unfocused";
const IN_TAB_ORDER = 0;
const NOT_LAID_OUT_PX = 0;
const FALLBACK_DEVICE_PIXEL_RATIO = 1;
const OPAQUE_CANVAS: CanvasRenderingContext2DSettings = {alpha: false};
const RESIZE_EVENT = "resize";
const ORIENTATION_CHANGE_EVENT = "orientationchange";
const CLICK_EVENT = "click";
const CHANGE_EVENT = "change";
const FOCUS_IN_EVENT = "focusin";
const FOCUS_OUT_EVENT = "focusout";
const ONCE: AddEventListenerOptions = {once: true};

type DisplayWindow = Window & typeof globalThis;

export function devicePixelRatioOf(window: Window): number {
    const ratio = window.devicePixelRatio;
    return ratio > 0 ? ratio : FALLBACK_DEVICE_PIXEL_RATIO;
}

export function currentDevicePixelRatio(): number {
    return devicePixelRatioOf(window);
}

export function watchDevicePixelRatio(window: Window, changed: () => void): () => void {
    let query: MediaQueryList | undefined;
    const rearmed = (): void => {
        changed();
        watch();
    };
    const watch = (): void => {
        query = window.matchMedia(`(resolution: ${devicePixelRatioOf(window)}dppx)`);
        query.addEventListener(CHANGE_EVENT, rearmed, ONCE);
    };
    watch();
    return () => query?.removeEventListener(CHANGE_EVENT, rearmed);
}

function keepsNothing(): void {
}

export class CanvasDisplayShell<Frame> {
    private _canvas = document.createElement("canvas");
    private context: CanvasRenderingContext2D | undefined;
    private readonly status = document.createElement("div");
    private readonly pendingAcknowledgements: (() => void)[] = [];
    private pendingFrame: Frame | undefined;
    private drawRequestedIn: Window | undefined;
    private showingError = false;
    private disposed = false;
    private fit: (() => void) | undefined;
    private followedWindow: Window | undefined;
    private stopFollowingWindow: () => void = stopNothing;
    private safeAreaProbe: SafeAreaProbe | undefined;
    private coveredEdges = NO_COVERED_SCREEN_EDGES;
    private readonly surfaceListeners = new Set<() => void>();

    public constructor(
        private readonly container: HTMLElement,
        private readonly draw: (frame: Frame) => void,
        private readonly discard: (frame: Frame) => void = keepsNothing,
    ) {
    }

    public get canvas(): HTMLCanvasElement {
        return this._canvas;
    }

    public replaceCanvas(): void {
        const replaced = this._canvas, focused = this.hasFocus();
        const replacement = replaced.cloneNode() as HTMLCanvasElement;
        replaced.before(replacement);
        this._canvas = replacement;
        if (focused) replacement.focus();
        replaced.remove();
    }

    public context2d(): CanvasRenderingContext2D {
        if (this.context !== undefined) return this.context;
        const context = this.canvas.getContext("2d", OPAQUE_CANVAS);
        if (context === null) throw new Error("This browser cannot draw on a 2D canvas");
        return this.context = context;
    }

    public mount(fit: () => void): void {
        this.fit = fit;
        this.canvas.tabIndex = IN_TAB_ORDER;
        this.status.id = STATUS_ELEMENT_ID;
        this.status.hidden = true;
        this.container.append(this.canvas, this.status);
        this.followWindow();
        fit();
        this.container.addEventListener(RESIZE_EVENT, this.containerResized);
        this.container.addEventListener(CLICK_EVENT, this.focusCanvas);
        if (!focusIsInEmbeddingPage(this.window())) this.canvas.focus();
        this.trackFocus();
    }

    public devicePixelRatio(): number {
        return devicePixelRatioOf(this.window());
    }

    private hasFocus(): boolean {
        return this.canvas.ownerDocument.activeElement === this.canvas;
    }

    public focus(): void {
        this.canvas.focus();
    }

    public setCursor(cursor: string): void {
        this.canvas.style.cursor = cursor;
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.surfaceListeners.clear();
        this.discardPendingFrame();
        this.stopFollowingWindow();
        this.stopFollowingWindow = stopNothing;
        this.container.removeEventListener(RESIZE_EVENT, this.containerResized);
        this.container.removeEventListener(CLICK_EVENT, this.focusCanvas);
        this.container.removeEventListener(FOCUS_IN_EVENT, this.showKeyboardFocus);
        this.container.removeEventListener(FOCUS_OUT_EVENT, this.showKeyboardFocus);
        this.canvas.remove();
        this.status.remove();
    }

    public containerBounds(): DOMRect {
        return this.container.getBoundingClientRect();
    }

    public onSurfaceChange(listener: () => void): () => void {
        const entry = (): void => listener();
        this.surfaceListeners.add(entry);
        return () => {
            this.surfaceListeners.delete(entry);
        };
    }

    public surfaceFitted(resized: boolean): void {
        const covered = this.measuredCoveredEdges();
        if (!resized && sameCoveredEdges(covered, this.coveredEdges)) return;
        this.coveredEdges = covered;
        for (const listener of [...this.surfaceListeners]) listener();
    }

    public withSafeArea<Surface extends SurfaceSize>(surface: Surface): Surface {
        const covered = this.coveredEdges;
        return sameCoveredEdges(covered, NO_COVERED_SCREEN_EDGES) ? surface : {...surface, safeArea: covered};
    }

    public hideStatus(): void {
        if (!this.showingError) this.status.hidden = true;
    }

    public present(frame: Frame, onPresented: () => void): void {
        if (this.disposed) {
            this.discard(frame);
            onPresented();
            return;
        }
        this.hideStatus();
        this.discardPendingFrame();
        this.pendingFrame = frame;
        this.pendingAcknowledgements.push(onPresented);
        this.requestDraw();
    }

    public showStatus(text: string): void {
        if (this.showingError) return;
        this.status.textContent = text;
        this.status.hidden = false;
    }

    public showError(text: string): void {
        this.showingError = true;
        this.status.textContent = text;
        this.status.classList.add(STATUS_ERROR_CLASS);
        this.status.hidden = false;
        console.error(text);
    }

    private discardPendingFrame(): void {
        const pending = this.pendingFrame;
        this.pendingFrame = undefined;
        if (pending !== undefined) this.discard(pending);
    }

    public window(): DisplayWindow {
        return this.canvas.ownerDocument.defaultView ?? window;
    }

    private readonly focusCanvas = (): void => {
        this.canvas.focus();
    };

    private readonly containerResized = (): void => {
        if (this.disposed) return;
        this.followWindow();
        this.fit?.();
    };

    private readonly laidOutSizeChanged = (): void => {
        const {width, height} = this.containerBounds();
        if (width > NOT_LAID_OUT_PX && height > NOT_LAID_OUT_PX) this.containerResized();
    };

    private readonly orientationChanged = (): void => {
        this.containerResized();
        this.window().requestAnimationFrame(this.containerResized);
    };

    private measuredCoveredEdges(): CoveredScreenEdges {
        const probe = this.safeAreaProbe;
        if (probe === undefined) return NO_COVERED_SCREEN_EDGES;
        return coveredContainerFractions(this.canvas.getBoundingClientRect(), layoutViewportSizeOf(this.canvas.ownerDocument), probe.insets());
    }

    private followWindow(): void {
        const fit = this.fit;
        const current = this.window();
        if (fit === undefined || current === this.followedWindow) return;
        this.stopFollowingWindow();
        this.followedWindow = current;
        const safeAreaProbe = mountSafeAreaProbe<HTMLElement>(this.canvas.ownerDocument, probe => current.getComputedStyle(probe));
        this.safeAreaProbe = safeAreaProbe;
        const screenOrientation = current.screen?.orientation as ScreenOrientation | undefined;
        current.addEventListener(RESIZE_EVENT, fit);
        current.addEventListener(ORIENTATION_CHANGE_EVENT, this.orientationChanged);
        screenOrientation?.addEventListener(CHANGE_EVENT, this.orientationChanged);
        const stopWatchingRatio = watchDevicePixelRatio(current, fit);
        const stopWatchingSizes = watchElementSizes(current, [this.container, safeAreaProbe.element], this.laidOutSizeChanged);
        this.stopFollowingWindow = () => {
            current.removeEventListener(RESIZE_EVENT, fit);
            current.removeEventListener(ORIENTATION_CHANGE_EVENT, this.orientationChanged);
            screenOrientation?.removeEventListener(CHANGE_EVENT, this.orientationChanged);
            stopWatchingRatio();
            stopWatchingSizes();
            safeAreaProbe.remove();
        };
        if (this.drawRequestedIn !== undefined) this.requestDraw();
    }

    private requestDraw(): void {
        const current = this.window();
        if (this.drawRequestedIn === current) return;
        this.drawRequestedIn = current;
        current.requestAnimationFrame(this.drawPendingFrame);
    }

    private readonly drawPendingFrame = (): void => {
        this.drawRequestedIn = undefined;
        const frame = this.pendingFrame;
        this.pendingFrame = undefined;
        if (frame !== undefined) this.draw(frame);
        for (const acknowledge of this.pendingAcknowledgements.splice(0)) acknowledge();
    };

    private trackFocus(): void {
        this.container.addEventListener(FOCUS_IN_EVENT, this.showKeyboardFocus);
        this.container.addEventListener(FOCUS_OUT_EVENT, this.showKeyboardFocus);
        this.showKeyboardFocus();
    }

    private readonly showKeyboardFocus = (): void => {
        const document = this.canvas.ownerDocument;
        document.body.classList.toggle(UNFOCUSED_CLASS, !this.container.contains(document.activeElement));
    };
}
