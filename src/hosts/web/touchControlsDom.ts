import type {DomConsumable, DomFocusEvent, DomListenerOptions} from "./domInputEvents";
import type {SafeAreaInsets} from "./safeAreaInsets";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import type {TiltReading} from "./touchTilt";

export interface TouchPointerEvent extends DomConsumable {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly clientX: number;
    readonly clientY: number;
}

export interface TouchOverlayRect {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

export interface TouchOverlaySize {
    readonly widthPx: number;
    readonly heightPx: number;
}

export interface TouchOverlayStyle {
    setProperty(name: string, value: string): void;
}

export interface TouchOverlayClassList {
    toggle(token: string, force?: boolean): boolean;
}

export interface TouchOverlayElementEventMap {
    pointerdown: TouchPointerEvent;
    pointermove: TouchPointerEvent;
    pointerup: TouchPointerEvent;
    pointercancel: TouchPointerEvent;
    lostpointercapture: TouchPointerEvent;
    mousedown: DomConsumable;
    touchstart: DomConsumable;
    click: DomConsumable;
    contextmenu: DomConsumable;
}

export interface TouchOverlayElement {
    readonly style: TouchOverlayStyle;
    readonly classList: TouchOverlayClassList;
    className: string;
    textContent: string | null;
    remove(): void;
    addEventListener<K extends keyof TouchOverlayElementEventMap>(type: K, listener: (event: TouchOverlayElementEventMap[K]) => void, options?: DomListenerOptions): void;
    removeEventListener<K extends keyof TouchOverlayElementEventMap>(type: K, listener: (event: TouchOverlayElementEventMap[K]) => void, options?: DomListenerOptions): void;
    setPointerCapture?(pointerId: number): void;
    getBoundingClientRect(): TouchOverlayRect;
}

export interface TouchOverlayContainerEventMap {
    focusout: DomFocusEvent;
}

export interface TouchOverlayContainer {
    contains(other: unknown): boolean;
    getBoundingClientRect(): TouchOverlayRect;
    addEventListener<K extends keyof TouchOverlayContainerEventMap>(type: K, listener: (event: TouchOverlayContainerEventMap[K]) => void, options?: DomListenerOptions): void;
    removeEventListener<K extends keyof TouchOverlayContainerEventMap>(type: K, listener: (event: TouchOverlayContainerEventMap[K]) => void, options?: DomListenerOptions): void;
}

export interface TouchPointerKind {
    readonly pointerType: string;
}

export interface TouchOverlayViewEventMap {
    pointerdown: TouchPointerKind;
    resize: unknown;
    orientationchange: unknown;
    touchend: unknown;
    click: unknown;
    deviceorientation: TiltReading;
}

export interface TouchOverlayView {
    addEventListener<K extends keyof TouchOverlayViewEventMap>(type: K, listener: (event: TouchOverlayViewEventMap[K]) => void, options?: DomListenerOptions): void;
    removeEventListener<K extends keyof TouchOverlayViewEventMap>(type: K, listener: (event: TouchOverlayViewEventMap[K]) => void, options?: DomListenerOptions): void;
}

export interface TouchOrientationSensor {
    requestPermission?(): Promise<string>;
}

export enum TouchDeviceKind {
    Apple,
    Android,
    Unknown,
}

export interface TouchOverlayFocusOptions {
    readonly preventScroll: boolean;
}

export interface TouchOverlayFocusable {
    focus(options?: TouchOverlayFocusOptions): void;
}

export interface TouchOverlayPage<E extends TouchOverlayElement> {
    readonly container: TouchOverlayContainer;
    readonly view: TouchOverlayView;
    createElement(): E;
    createStyleSheet(cssText: string): E;
    append(parent: E, child: E): void;
    mountOverlay(root: E): void;
    mountStyleSheet(sheet: E): void;
    activeElement(): unknown;
    primaryPointerIsCoarse(): boolean;
    orientationSensor(): TouchOrientationSensor | undefined;
    screenAngleDegrees(): number;
    deviceKind(): TouchDeviceKind;
    startTimer(run: () => void, delayMs: number): () => void;
    viewportSize(): TouchOverlaySize;
    onLaidOutSizeChange(changed: () => void): () => void;
    safeAreaInsets(): SafeAreaInsets;
    reserveAroundContainer(area: ReservedTouchArea): void;
}
