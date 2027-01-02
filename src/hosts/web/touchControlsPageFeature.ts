import {TOUCH_CONTROLS_CHANNEL_NAME} from "../../engine/input/touchControlsCommands";
import {readTouchControlsCommand} from "../../engine/input/touchControlsCommandDecoding";
import {layoutViewportSizeOf, watchElementSizes} from "./elementSizeWatch";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {mountSafeAreaProbe} from "./safeAreaInsets";
import type {SafeAreaProbe} from "./safeAreaInsets";
import {TouchDeviceKind} from "./touchControlsDom";
import type {TouchOrientationSensor, TouchOverlayPage} from "./touchControlsDom";
import {installTouchControlsOverlay} from "./touchControlsOverlay";
import type {ReservedTouchArea} from "./touchControlsReservedArea";

const DIV = "div";
const STYLE = "style";
const COARSE_POINTER_QUERY = "(pointer: coarse)";
const UPRIGHT_DEGREES = 0;
const RESIZE_EVENT = "resize";
const PAGE_OWN_VALUE = "";
const NOTHING_PX = 0;
const APPLE_TOUCH_AGENT = /iPhone|iPad|iPod/;
const ANDROID_AGENT = /Android/;

interface OrientationWindow {
    readonly DeviceOrientationEvent?: TouchOrientationSensor;
    readonly orientation?: number;
}

function screenAngleOf(view: Window): number {
    const angle = view.screen?.orientation?.angle;
    if (typeof angle === "number") return angle;
    const legacyAngle = (view as unknown as OrientationWindow).orientation;
    return typeof legacyAngle === "number" ? legacyAngle : UPRIGHT_DEGREES;
}

function deviceKindOf(userAgent: string): TouchDeviceKind {
    if (APPLE_TOUCH_AGENT.test(userAgent)) return TouchDeviceKind.Apple;
    return ANDROID_AGENT.test(userAgent) ? TouchDeviceKind.Android : TouchDeviceKind.Unknown;
}

function startTimerIn(view: Window, run: () => void, delayMs: number): () => void {
    const timer = view.setTimeout(run, delayMs);
    return () => view.clearTimeout(timer);
}

function marginOf(reservedPx: number): string {
    return reservedPx > NOTHING_PX ? `${reservedPx}px` : PAGE_OWN_VALUE;
}

function reserveAroundContainer(container: HTMLElement, view: Window & typeof globalThis, area: ReservedTouchArea): void {
    container.style.marginLeft = marginOf(area.leftPx);
    container.style.marginRight = marginOf(area.rightPx);
    container.style.marginBottom = marginOf(area.bottomPx);
    container.dispatchEvent(new view.Event(RESIZE_EVENT));
}

function viewOf(container: HTMLElement): Window & typeof globalThis {
    return container.ownerDocument.defaultView ?? window;
}

function domTouchOverlayPage(container: HTMLElement, safeArea: SafeAreaProbe<HTMLElement>): TouchOverlayPage<HTMLElement> {
    const page = container.ownerDocument;
    const view = viewOf(container);
    return {
        container,
        view,
        createElement: () => page.createElement(DIV),
        createStyleSheet: cssText => {
            const sheet = page.createElement(STYLE);
            sheet.textContent = cssText;
            return sheet;
        },
        append: (parent, child) => parent.append(child),
        mountOverlay: root => container.after(root),
        mountStyleSheet: sheet => page.head.append(sheet),
        activeElement: () => page.activeElement,
        primaryPointerIsCoarse: () => typeof view.matchMedia === "function" && view.matchMedia(COARSE_POINTER_QUERY).matches,
        orientationSensor: () => (view as unknown as OrientationWindow).DeviceOrientationEvent,
        screenAngleDegrees: () => screenAngleOf(view),
        deviceKind: () => deviceKindOf(view.navigator.userAgent),
        startTimer: (run, delayMs) => startTimerIn(view, run, delayMs),
        viewportSize: () => layoutViewportSizeOf(page),
        onLaidOutSizeChange: changed => watchElementSizes(view, [container, safeArea.element], changed),
        safeAreaInsets: () => safeArea.insets(),
        reserveAroundContainer: area => reserveAroundContainer(container, view, area),
    };
}

function installTouchControlsPageFeature(context: PageHostContext): () => void {
    const {container} = context;
    const safeArea = mountSafeAreaProbe<HTMLElement>(container.ownerDocument, probe => viewOf(container).getComputedStyle(probe));
    const overlay = installTouchControlsOverlay(domTouchOverlayPage(container, safeArea), context.page.input);
    const unhandle = hostCommandRouterOf(context.page).handle(TOUCH_CONTROLS_CHANNEL_NAME, reader => overlay.play(readTouchControlsCommand(reader)));
    return () => {
        unhandle();
        overlay.uninstall();
        safeArea.remove();
    };
}

export const TOUCH_CONTROLS_PAGE_FEATURE: PageHostFeature = {install: installTouchControlsPageFeature};
