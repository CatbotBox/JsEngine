import {TOUCH_CONTROLS_CHANNEL_NAME} from "../../engine/input/touchControlsCommands";
import {readTouchControlsCommand} from "../../engine/input/touchControlsCommandDecoding";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import type {TouchOrientationSensor, TouchOverlayPage} from "./touchControlsDom";
import {installTouchControlsOverlay} from "./touchControlsOverlay";

const DIV = "div";
const STYLE = "style";
const COARSE_POINTER_QUERY = "(pointer: coarse)";
const UPRIGHT_DEGREES = 0;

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

function domTouchOverlayPage(container: HTMLElement): TouchOverlayPage<HTMLElement> {
    const page = container.ownerDocument;
    const view = page.defaultView ?? window;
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
    };
}

function installTouchControlsPageFeature(context: PageHostContext): () => void {
    const overlay = installTouchControlsOverlay(domTouchOverlayPage(context.container), context.page.input);
    const unhandle = hostCommandRouterOf(context.page).handle(TOUCH_CONTROLS_CHANNEL_NAME, reader => overlay.play(readTouchControlsCommand(reader)));
    return () => {
        unhandle();
        overlay.uninstall();
    };
}

export const TOUCH_CONTROLS_PAGE_FEATURE: PageHostFeature = {install: installTouchControlsPageFeature};
