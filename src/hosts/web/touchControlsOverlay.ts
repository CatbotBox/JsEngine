import {GamepadAxis} from "../../engine/input/gamepadAxis";
import type {GamepadButton} from "../../engine/input/gamepadButton";
import type {InputEventSink} from "../../engine/input/inputEvent";
import type {TouchControlsCommand, TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TOUCH_CONTROLS_PAD} from "../../engine/input/touchControlsCommands";
import {TouchGyroStick} from "../../engine/input/touchControlsGyro";
import {TouchControlsOrientation} from "../../engine/input/touchControlsOrientation";
import {TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {TouchControlsVisibility} from "../../engine/input/touchControlsVisibility";
import {HALF} from "../../engine/math/units";
import type {DomConsumable, DomFocusEvent, DomListenerOptions} from "./domInputEvents";
import {TouchDeviceKind} from "./touchControlsDom";
import type {
    TouchOverlayElement,
    TouchOverlayElementEventMap,
    TouchOverlayFocusable,
    TouchOverlayPage,
    TouchOverlayRect,
    TouchPointerEvent,
    TouchPointerKind,
} from "./touchControlsDom";
import {groupedButtonsOf, hasTrackLevers, isMainButton, isPauseButton, pauseButtonsOf} from "./touchControlsButtonPlaces";
import {NO_RESERVED_AREA, reservedTouchAreaOf, reservesBand, reservesColumns, sameReservedArea} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {touchControlSizesOf} from "./touchControlsSizes";
import {TOUCH_CONTROLS_CLASSES, TOUCH_CONTROLS_SIZE_PROPERTIES, TOUCH_CONTROLS_STYLE_SHEET} from "./touchControlsStyle";
import {pullCenterAfterFinger, stickDeflectionInto, StickLanding} from "./touchStick";
import type {StickDeflection} from "./touchStick";
import {TouchTrackLevers} from "./touchTrackLevers";
import type {TrackLeversListener} from "./touchTrackLevers";
import {TiltRefusal, TouchTiltToggle} from "./touchTiltToggle";
import type {TiltToggleListener} from "./touchTiltToggle";

export const TOUCH_CONTROLS_PAD_ID = "Touch controls";

const STANDARD_MAPPING = true;
const NO_POINTER = -1;
const CENTERED = 0;
const RELEASED_VALUE = 0;
const PRESSED_VALUE = 1;
const AXIS_VALUE_EPSILON_FRACTION = 0.01;
const FULL_PUSH_RADIUS_FRACTION = 0.7;
const TOUCH_POINTER_TYPE = "touch";
const NO_TRANSFORM = "none";
const PIXELS = "px";
const CAPTURE: DomListenerOptions = {capture: true};
const CAPTURE_PASSIVE: DomListenerOptions = {capture: true, passive: true};
const CANCELABLE: DomListenerOptions = {passive: false};
const SHOWN = true;
const PRESSED = true;
const RELEASED = false;
const PREVENT_SCROLL = {preventScroll: true} as const;
const TRANSPARENT = 0;
const OPAQUE = 1;
const NO_LABEL = "";
export const PORTRAIT_NOTICE_TITLE = "Best played in landscape or on desktop";
export const PORTRAIT_NOTICE_DETAIL = "Turn your phone sideways to play";
export const PORTRAIT_NOTICE_DISMISS = "Play anyway";
export const TILT_DENIED_TITLE = "Your browser is blocking tilt";
export const TILT_NOT_ASKED_TITLE = "Your browser did not ask to allow tilt";
export const TILT_HELP_APPLE = "Close the browser app completely, open the game again, press TILT and choose Allow.";
export const TILT_HELP_ANDROID = "Tap the icon left of the address, then Permissions, Motion sensors, Allow. If it isn't there: browser menu, Settings, Site settings, Motion sensors. Then reload the page.";
export const TILT_HELP_APPLE_PREFIX = "iPhone or iPad: ";
export const TILT_HELP_ANDROID_PREFIX = "Android: ";
export const TILT_BROWSER_ANSWER_PREFIX = "Browser answer: ";
export const TILT_HELP_DISMISS = "OK";

enum AutoTouchState {
    NotTouched,
    Touched,
    OtherInputSinceTouch,
}

function tiltHelpDetails(device: TouchDeviceKind): readonly string[] {
    switch (device) {
        case TouchDeviceKind.Apple:
            return [TILT_HELP_APPLE];
        case TouchDeviceKind.Android:
            return [TILT_HELP_ANDROID];
        case TouchDeviceKind.Unknown:
            return [TILT_HELP_APPLE_PREFIX + TILT_HELP_APPLE, TILT_HELP_ANDROID_PREFIX + TILT_HELP_ANDROID];
    }
}

class StickOutput {
    public sentX = CENTERED;
    public sentY = CENTERED;

    public constructor(public readonly axisX: GamepadAxis, public readonly axisY: GamepadAxis) {
    }

    public forgetSent(): void {
        this.sentX = CENTERED;
        this.sentY = CENTERED;
    }
}

interface StickSide {
    readonly stickClass: string;
    readonly zoneClass: string;
    readonly landing: StickLanding;
}

const LEFT_STICK: StickSide = {stickClass: TOUCH_CONTROLS_CLASSES.leftStick, zoneClass: TOUCH_CONTROLS_CLASSES.leftStickZone, landing: StickLanding.CenterMovesToFinger};
const RIGHT_STICK: StickSide = {stickClass: TOUCH_CONTROLS_CLASSES.rightStick, zoneClass: TOUCH_CONTROLS_CLASSES.rightStickZone, landing: StickLanding.CenterStays};

class StickControl<E extends TouchOverlayElement> {
    public pointerId = NO_POINTER;
    public centerX = CENTERED;
    public centerY = CENTERED;
    public restX = CENTERED;
    public restY = CENTERED;
    public radius = CENTERED;

    public constructor(public readonly zone: E, public readonly base: E, public readonly knob: E, public readonly output: StickOutput, public readonly landing: StickLanding) {
    }
}

class ButtonControl<E extends TouchOverlayElement> {
    public readonly pointers = new Set<number>();
    public pressedSent = false;

    public constructor(public readonly element: E, public readonly button: GamepadButton) {
    }
}

function contains(rect: TouchOverlayRect, x: number, y: number): boolean {
    return x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
}

function translation(xPx: number, yPx: number): string {
    return `translate(${xPx}${PIXELS}, ${yPx}${PIXELS})`;
}

function consume(event: DomConsumable): void {
    event.preventDefault();
    event.stopPropagation();
}

function isFocusable(value: unknown): value is TouchOverlayFocusable {
    return typeof value === "object" && value !== null && typeof (value as Partial<TouchOverlayFocusable>).focus === "function";
}

function visibleOpacity(opacity: number): number {
    if (!Number.isFinite(opacity)) return OPAQUE;
    return opacity < TRANSPARENT ? TRANSPARENT : opacity > OPAQUE ? OPAQUE : opacity;
}

function axisChanged(value: number, sent: number): boolean {
    return value === CENTERED ? sent !== CENTERED : Math.abs(value - sent) > AXIS_VALUE_EPSILON_FRACTION;
}

export class TouchControlsOverlay<E extends TouchOverlayElement> implements TiltToggleListener, TrackLeversListener {
    private layout: TouchControlsLayout | undefined = undefined;
    private autoTouch: AutoTouchState;
    private root: E | undefined = undefined;
    private styleSheet: E | undefined = undefined;
    private connected = false;
    private focusToRestore: unknown = undefined;
    private sticks: StickControl<E>[] = [];
    private buttons: ButtonControl<E>[] = [];
    private levers: TouchTrackLevers<E> | undefined = undefined;
    private readonly controlListenerRemovers: (() => void)[] = [];
    private readonly deflection: StickDeflection = {x: CENTERED, y: CENTERED};
    private readonly leftOutput = new StickOutput(GamepadAxis.LeftX, GamepadAxis.LeftY);
    private readonly rightOutput = new StickOutput(GamepadAxis.RightX, GamepadAxis.RightY);
    private tilt: TouchTiltToggle<E> | undefined = undefined;
    private tiltOutput: StickOutput | undefined = undefined;
    private tiltSending = false;
    private readonly lastTilt: StickDeflection = {x: CENTERED, y: CENTERED};
    private reserved: ReservedTouchArea = NO_RESERVED_AREA;
    private notice: E | undefined = undefined;
    private noticeDismissed = false;
    private tiltHelp: E | undefined = undefined;

    public constructor(private readonly page: TouchOverlayPage<E>, private readonly sink: InputEventSink) {
        this.autoTouch = page.primaryPointerIsCoarse() ? AutoTouchState.Touched : AutoTouchState.NotTouched;
    }

    public install(): void {
        const {view, container} = this.page;
        view.addEventListener("pointerdown", this.onPagePointerDown, CAPTURE_PASSIVE);
        view.addEventListener("resize", this.onViewResize);
        view.addEventListener("orientationchange", this.onOrientationChange);
        container.addEventListener("focusout", this.onContainerFocusOut, CAPTURE);
    }

    public uninstall(): void {
        this.layout = undefined;
        this.refresh();
        const {view, container} = this.page;
        view.removeEventListener("pointerdown", this.onPagePointerDown, CAPTURE_PASSIVE);
        view.removeEventListener("resize", this.onViewResize);
        view.removeEventListener("orientationchange", this.onOrientationChange);
        container.removeEventListener("focusout", this.onContainerFocusOut, CAPTURE);
        this.styleSheet?.remove();
        this.styleSheet = undefined;
    }

    public play(command: TouchControlsCommand): void {
        switch (command.kind) {
            case "showLayout":
                this.applyLayout(command.layout);
                return;
            case "remove":
                this.removeLayout();
                return;
            case "switchedFromTouch":
                this.hideUntilTouch();
                return;
        }
    }

    public applyLayout(layout: TouchControlsLayout): void {
        this.layout = layout;
        if (this.autoTouch === AutoTouchState.NotTouched && this.page.primaryPointerIsCoarse()) this.autoTouch = AutoTouchState.Touched;
        if (this.root !== undefined) this.removeControls();
        this.refresh();
    }

    public removeLayout(): void {
        this.layout = undefined;
        this.refresh();
    }

    public hideUntilTouch(): void {
        if (this.autoTouch !== AutoTouchState.Touched) return;
        this.autoTouch = AutoTouchState.OtherInputSinceTouch;
        this.refresh();
    }

    private wantsShown(): boolean {
        const layout = this.layout;
        if (layout === undefined) return false;
        switch (layout.visibility) {
            case TouchControlsVisibility.Always:
                return true;
            case TouchControlsVisibility.Never:
                return false;
            case TouchControlsVisibility.Auto:
                return this.autoTouch === AutoTouchState.Touched;
        }
    }

    private refresh(): void {
        const layout = this.layout;
        if (layout !== undefined && this.wantsShown()) {
            if (this.root === undefined) this.show(layout);
            return;
        }
        if (this.root !== undefined || this.connected) this.hide();
    }

    private show(layout: TouchControlsLayout): void {
        if (this.styleSheet === undefined) {
            this.styleSheet = this.page.createStyleSheet(TOUCH_CONTROLS_STYLE_SHEET);
            this.page.mountStyleSheet(this.styleSheet);
        }
        this.buildControls(layout);
        if (this.connected) return;
        this.connected = true;
        this.sink.enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_CONTROLS_PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    private hide(): void {
        this.removeControls();
        this.reserve(NO_RESERVED_AREA);
        if (!this.connected) return;
        this.connected = false;
        this.sink.enqueue({type: "gamepadDisconnected", pad: TOUCH_CONTROLS_PAD});
    }

    private buildControls(layout: TouchControlsLayout): void {
        const page = this.page;
        const root = page.createElement();
        root.className = TOUCH_CONTROLS_CLASSES.root;
        root.style.setProperty("opacity", String(visibleOpacity(layout.opacity)));
        this.listen(root, "mousedown", consume, CANCELABLE);
        this.listen(root, "touchstart", consume, CANCELABLE);
        this.listen(root, "contextmenu", consume);
        const levers = hasTrackLevers(layout);
        if (levers) this.levers = new TouchTrackLevers(page, root, layout.leftStickLabel, layout.rightStickLabel, this);
        else if (layout.leftStick) this.buildStick(root, LEFT_STICK, this.leftOutput, layout.leftStickLabel);
        if (layout.rightStick && !levers) this.buildStick(root, RIGHT_STICK, this.rightOutput, layout.rightStickLabel);
        this.buildTilt(layout, root);
        for (const {button, label} of pauseButtonsOf(layout)) page.append(root, this.buildButton(button, label, `${TOUCH_CONTROLS_CLASSES.button} ${TOUCH_CONTROLS_CLASSES.pauseButton}`));
        const grouped = groupedButtonsOf(layout);
        if (grouped.length > 0) {
            const group = page.createElement();
            group.className = this.buttonGroupClass(layout);
            for (const {button, label} of grouped) page.append(group, this.buildButton(button, label, isMainButton(button, layout) ? `${TOUCH_CONTROLS_CLASSES.button} ${TOUCH_CONTROLS_CLASSES.mainButton}` : TOUCH_CONTROLS_CLASSES.button));
            page.append(root, group);
        }
        this.root = root;
        if (layout.orientation === TouchControlsOrientation.Landscape) this.buildPortraitNotice();
        this.positionRoot(root, layout);
        page.mountOverlay(root);
    }

    private buttonGroupClass(layout: TouchControlsLayout): string {
        if (hasTrackLevers(layout)) return `${TOUCH_CONTROLS_CLASSES.buttons} ${TOUCH_CONTROLS_CLASSES.buttonsAboveLever}`;
        return layout.rightStick ? `${TOUCH_CONTROLS_CLASSES.buttons} ${TOUCH_CONTROLS_CLASSES.buttonsAboveStick}` : TOUCH_CONTROLS_CLASSES.buttons;
    }

    private buildTilt(layout: TouchControlsLayout, root: E): void {
        const output = this.outputOf(layout.gyro.stick);
        const sensor = this.page.orientationSensor();
        if (output === undefined || sensor === undefined) return;
        this.tiltOutput = output;
        this.tilt = new TouchTiltToggle(this.page, sensor, layout.gyro, this);
        this.page.append(root, this.tilt.element);
    }

    private outputOf(stick: TouchGyroStick): StickOutput | undefined {
        switch (stick) {
            case TouchGyroStick.Left:
                return this.leftOutput;
            case TouchGyroStick.Right:
                return this.rightOutput;
            case TouchGyroStick.None:
                return undefined;
        }
    }

    private buildPortraitNotice(): void {
        this.notice = this.mountedNotice(PORTRAIT_NOTICE_TITLE, [PORTRAIT_NOTICE_DETAIL], PORTRAIT_NOTICE_DISMISS, () => {
            this.noticeDismissed = true;
            this.showNoticeIfPortrait();
        });
    }

    private mountedNotice(titleText: string, detailTexts: readonly string[], dismissText: string, onDismiss: () => void, smallPrintOrNone?: string): E {
        const page = this.page;
        const notice = page.createElement(), title = page.createElement(), dismiss = page.createElement();
        notice.className = TOUCH_CONTROLS_CLASSES.notice;
        title.className = TOUCH_CONTROLS_CLASSES.noticeTitle;
        title.textContent = titleText;
        dismiss.className = TOUCH_CONTROLS_CLASSES.noticeDismiss;
        dismiss.textContent = dismissText;
        page.append(notice, title);
        for (const text of detailTexts) {
            const detail = page.createElement();
            detail.className = TOUCH_CONTROLS_CLASSES.noticeDetail;
            detail.textContent = text;
            page.append(notice, detail);
        }
        if (smallPrintOrNone !== undefined) {
            const smallPrint = page.createElement();
            smallPrint.className = TOUCH_CONTROLS_CLASSES.noticeSmallPrint;
            smallPrint.textContent = smallPrintOrNone;
            page.append(notice, smallPrint);
        }
        page.append(notice, dismiss);
        this.listen(notice, "pointerdown", consume);
        this.listen(notice, "mousedown", consume, CANCELABLE);
        this.listen(notice, "touchstart", consume, CANCELABLE);
        this.listen(notice, "contextmenu", consume);
        this.listen(dismiss, "pointerdown", event => {
            consume(event);
            onDismiss();
        });
        page.mountOverlay(notice);
        return notice;
    }

    private showNoticeIfPortrait(): void {
        if (this.notice === undefined) return;
        const viewport = this.page.viewportSize();
        this.notice.classList.toggle(TOUCH_CONTROLS_CLASSES.noticeShown, viewport.heightPx > viewport.widthPx && !this.noticeDismissed);
    }

    private buildStick(root: E, side: StickSide, output: StickOutput, label: string): void {
        const zone = this.page.createElement(), base = this.page.createElement(), knob = this.page.createElement();
        zone.className = `${TOUCH_CONTROLS_CLASSES.stickZone} ${side.zoneClass}`;
        base.className = `${TOUCH_CONTROLS_CLASSES.stick} ${side.stickClass}`;
        knob.className = TOUCH_CONTROLS_CLASSES.knob;
        if (label !== NO_LABEL) {
            const caption = this.page.createElement();
            caption.className = TOUCH_CONTROLS_CLASSES.stickLabel;
            caption.textContent = label;
            this.page.append(base, caption);
        }
        this.page.append(base, knob);
        this.page.append(root, zone);
        this.page.append(root, base);
        const stick = new StickControl(zone, base, knob, output, side.landing);
        this.sticks.push(stick);
        this.listen(zone, "pointerdown", event => this.onStickDown(stick, event));
        this.listen(zone, "pointermove", event => this.onStickMove(stick, event));
        const end = (event: TouchPointerEvent): void => this.onStickEnd(stick, event);
        this.listen(zone, "pointerup", end);
        this.listen(zone, "pointercancel", end);
        this.listen(zone, "lostpointercapture", end);
    }

    private buildButton(button: GamepadButton, label: string, className: string): E {
        const element = this.page.createElement();
        element.className = className;
        element.textContent = label;
        const control = new ButtonControl(element, button);
        this.buttons.push(control);
        this.listen(element, "pointerdown", event => this.onButtonDown(control, event));
        const end = (event: TouchPointerEvent): void => this.onButtonEnd(control, event);
        this.listen(element, "pointerup", end);
        this.listen(element, "pointercancel", end);
        this.listen(element, "lostpointercapture", end);
        return element;
    }

    private listen<K extends keyof TouchOverlayElementEventMap>(element: E, type: K, listener: (event: TouchOverlayElementEventMap[K]) => void, options?: DomListenerOptions): void {
        element.addEventListener(type, listener, options);
        this.controlListenerRemovers.push(() => element.removeEventListener(type, listener, options));
    }

    private removeControls(): void {
        this.tilt?.dispose();
        this.tilt = undefined;
        this.levers?.dispose();
        this.levers = undefined;
        this.releaseAll();
        this.tiltOutput = undefined;
        for (const remove of this.controlListenerRemovers) remove();
        this.controlListenerRemovers.length = 0;
        this.root?.remove();
        this.notice?.remove();
        this.notice = undefined;
        this.closeTiltHelp();
        this.root = undefined;
        this.sticks = [];
        this.buttons = [];
    }

    private positionRoot(root: E, layout: TouchControlsLayout): void {
        const full = this.fullArea();
        root.style.setProperty("left", `${full.left}${PIXELS}`);
        root.style.setProperty("top", `${full.top}${PIXELS}`);
        root.style.setProperty("width", `${full.width}${PIXELS}`);
        root.style.setProperty("height", `${full.height}${PIXELS}`);
        if (layout.placement === TouchControlsPlacement.Overlay) this.reserve(NO_RESERVED_AREA);
        else this.placeBeside(root, layout, full);
        const overPicture = sameReservedArea(this.reserved, NO_RESERVED_AREA);
        root.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltAboveStick, overPicture && layout.leftStick && !hasTrackLevers(layout));
        this.showNoticeIfPortrait();
    }

    private fullArea(): TouchOverlayRect {
        const rect = this.page.container.getBoundingClientRect(), reserved = this.reserved;
        return {
            left: rect.left - reserved.leftPx,
            top: rect.top,
            width: rect.width + reserved.leftPx + reserved.rightPx,
            height: rect.height + reserved.bottomPx,
        };
    }

    private placeBeside(root: E, layout: TouchControlsLayout, full: TouchOverlayRect): void {
        const viewport = this.page.viewportSize();
        const sizes = touchControlSizesOf(viewport.widthPx, viewport.heightPx);
        const area = reservedTouchAreaOf(layout, full.width, full.height, sizes, this.page.safeAreaInsets());
        root.style.setProperty(TOUCH_CONTROLS_SIZE_PROPERTIES.stick, `${sizes.stickPx}${PIXELS}`);
        root.style.setProperty(TOUCH_CONTROLS_SIZE_PROPERTIES.button, `${sizes.buttonPx}${PIXELS}`);
        root.style.setProperty(TOUCH_CONTROLS_SIZE_PROPERTIES.gap, `${sizes.gapPx}${PIXELS}`);
        root.style.setProperty(TOUCH_CONTROLS_SIZE_PROPERTIES.column, `${area.leftPx}${PIXELS}`);
        root.style.setProperty(TOUCH_CONTROLS_SIZE_PROPERTIES.rightColumn, `${area.rightPx}${PIXELS}`);
        root.classList.toggle(TOUCH_CONTROLS_CLASSES.columns, reservesColumns(area));
        root.classList.toggle(TOUCH_CONTROLS_CLASSES.band, reservesBand(area));
        this.reserve(area);
    }

    private reserve(area: ReservedTouchArea): void {
        if (sameReservedArea(area, this.reserved)) return;
        this.reserved = area;
        this.page.reserveAroundContainer(area);
    }

    private releaseAll(): void {
        for (const stick of this.sticks) this.releaseStick(stick);
        for (const button of this.buttons) this.releaseButton(button);
    }

    private onStickDown(stick: StickControl<E>, event: TouchPointerEvent): void {
        consume(event);
        this.rememberFocus();
        if (stick.pointerId !== NO_POINTER) return;
        stick.pointerId = event.pointerId;
        stick.zone.setPointerCapture?.(event.pointerId);
        const rect = stick.base.getBoundingClientRect();
        stick.restX = rect.left + rect.width * HALF;
        stick.restY = rect.top + rect.height * HALF;
        stick.radius = rect.width * HALF;
        const startsAtFinger = stick.landing === StickLanding.CenterMovesToFinger;
        stick.centerX = startsAtFinger ? event.clientX : stick.restX;
        stick.centerY = startsAtFinger ? event.clientY : stick.restY;
        this.moveStick(stick, event);
    }

    private onStickMove(stick: StickControl<E>, event: TouchPointerEvent): void {
        if (event.pointerId !== stick.pointerId) return;
        consume(event);
        this.moveStick(stick, event);
    }

    private onStickEnd(stick: StickControl<E>, event: TouchPointerEvent): void {
        if (event.pointerId !== stick.pointerId) return;
        consume(event);
        this.releaseStick(stick);
        this.restoreFocus();
    }

    private moveStick(stick: StickControl<E>, event: TouchPointerEvent): void {
        pullCenterAfterFinger(stick, event.clientX, event.clientY, stick.radius);
        const travel = stick.radius * FULL_PUSH_RADIUS_FRACTION;
        const deflection = stickDeflectionInto(event.clientX - stick.centerX, event.clientY - stick.centerY, travel, this.deflection);
        stick.base.style.setProperty("transform", translation(stick.centerX - stick.restX, stick.centerY - stick.restY));
        stick.knob.style.setProperty("transform", translation(deflection.x * travel, deflection.y * travel));
        this.sendStick(stick.output, deflection.x, deflection.y);
    }

    private releaseStick(stick: StickControl<E>): void {
        if (stick.pointerId === NO_POINTER) return;
        stick.pointerId = NO_POINTER;
        stick.base.style.setProperty("transform", NO_TRANSFORM);
        stick.knob.style.setProperty("transform", NO_TRANSFORM);
        if (this.tiltSending && stick.output === this.tiltOutput) this.sendStick(stick.output, this.lastTilt.x, this.lastTilt.y);
        else this.sendStick(stick.output, CENTERED, CENTERED);
    }

    private sendStick(output: StickOutput, x: number, y: number): void {
        if (axisChanged(x, output.sentX)) {
            output.sentX = x;
            this.sink.enqueue({type: "gamepadAxis", pad: TOUCH_CONTROLS_PAD, axis: output.axisX, value: x});
        }
        if (axisChanged(y, output.sentY)) {
            output.sentY = y;
            this.sink.enqueue({type: "gamepadAxis", pad: TOUCH_CONTROLS_PAD, axis: output.axisY, value: y});
        }
    }

    private heldByFinger(output: StickOutput): boolean {
        if (output === this.leftOutput && this.levers?.held() === true) return true;
        return this.sticks.some(stick => stick.output === output && stick.pointerId !== NO_POINTER);
    }

    public leverTouched(event: TouchPointerEvent): void {
        consume(event);
        this.rememberFocus();
    }

    public leversMoved(drive: StickDeflection): void {
        this.sendStick(this.leftOutput, drive.x, drive.y);
    }

    public leverFingerMoved(event: TouchPointerEvent): void {
        consume(event);
        for (const button of this.buttons) {
            if (isPauseButton(button)) continue;
            const over = contains(button.element.getBoundingClientRect(), event.clientX, event.clientY);
            if (over && !button.pointers.has(event.pointerId)) this.pressButton(button, event.pointerId);
            else if (!over) this.liftFromButton(button, event.pointerId);
        }
    }

    public leverReleased(event: TouchPointerEvent): void {
        consume(event);
        for (const button of this.buttons) this.liftFromButton(button, event.pointerId);
        this.restoreFocus();
    }

    public tiltTouched(): void {
        this.rememberFocus();
    }

    public tiltToggled(): void {
        this.restoreFocus();
    }

    public tilted(deflection: StickDeflection): void {
        const output = this.tiltOutput;
        if (output === undefined) return;
        this.tiltSending = true;
        this.lastTilt.x = deflection.x;
        this.lastTilt.y = deflection.y;
        if (!this.heldByFinger(output)) this.sendStick(output, deflection.x, deflection.y);
    }

    public tiltStopped(): void {
        this.tiltSending = false;
        this.lastTilt.x = CENTERED;
        this.lastTilt.y = CENTERED;
        const output = this.tiltOutput;
        if (output !== undefined && !this.heldByFinger(output)) this.sendStick(output, CENTERED, CENTERED);
    }

    public tiltRefused(refusal: TiltRefusal, browserAnswer: string): void {
        this.closeTiltHelp();
        this.tiltHelp = this.mountedNotice(refusal === TiltRefusal.Denied ? TILT_DENIED_TITLE : TILT_NOT_ASKED_TITLE, tiltHelpDetails(this.page.deviceKind()), TILT_HELP_DISMISS, () => this.closeTiltHelp(), TILT_BROWSER_ANSWER_PREFIX + browserAnswer);
        this.tiltHelp.classList.toggle(TOUCH_CONTROLS_CLASSES.noticeShown, SHOWN);
    }

    private closeTiltHelp(): void {
        this.tiltHelp?.remove();
        this.tiltHelp = undefined;
    }

    private onButtonDown(control: ButtonControl<E>, event: TouchPointerEvent): void {
        consume(event);
        this.rememberFocus();
        control.element.setPointerCapture?.(event.pointerId);
        this.pressButton(control, event.pointerId);
    }

    private pressButton(control: ButtonControl<E>, pointerId: number): void {
        control.pointers.add(pointerId);
        control.element.classList.toggle(TOUCH_CONTROLS_CLASSES.pressed, PRESSED);
        if (control.pressedSent) return;
        control.pressedSent = true;
        this.sink.enqueue({type: "gamepadButton", pad: TOUCH_CONTROLS_PAD, button: control.button, pressed: PRESSED, value: PRESSED_VALUE});
    }

    private onButtonEnd(control: ButtonControl<E>, event: TouchPointerEvent): void {
        if (!control.pointers.has(event.pointerId)) return;
        consume(event);
        this.liftFromButton(control, event.pointerId);
        this.restoreFocus();
    }

    private liftFromButton(control: ButtonControl<E>, pointerId: number): void {
        if (control.pointers.delete(pointerId) && control.pointers.size === 0) this.releaseButton(control);
    }

    private releaseButton(control: ButtonControl<E>): void {
        control.pointers.clear();
        control.element.classList.toggle(TOUCH_CONTROLS_CLASSES.pressed, RELEASED);
        if (!control.pressedSent) return;
        control.pressedSent = false;
        this.sink.enqueue({type: "gamepadButton", pad: TOUCH_CONTROLS_PAD, button: control.button, pressed: RELEASED, value: RELEASED_VALUE});
    }

    private rememberFocus(): void {
        const active = this.page.activeElement();
        if (active !== null && active !== undefined && this.page.container.contains(active)) this.focusToRestore = active;
    }

    private restoreFocus(): void {
        const active = this.page.activeElement();
        if (active !== null && active !== undefined && this.page.container.contains(active)) return;
        const target = this.focusToRestore;
        if (isFocusable(target)) target.focus(PREVENT_SCROLL);
    }

    private readonly onPagePointerDown = (event: TouchPointerKind): void => {
        if (event.pointerType !== TOUCH_POINTER_TYPE || this.autoTouch === AutoTouchState.Touched) return;
        this.autoTouch = AutoTouchState.Touched;
        this.refresh();
    };

    private readonly onViewResize = (): void => {
        if (this.root !== undefined && this.layout !== undefined) this.positionRoot(this.root, this.layout);
    };

    private readonly onOrientationChange = (): void => {
        this.onViewResize();
        this.tilt?.recalibrate();
    };

    private readonly onContainerFocusOut = (event: DomFocusEvent): void => {
        const other = event.relatedTarget;
        if (other !== undefined && other !== null && this.page.container.contains(other)) return;
        this.leftOutput.forgetSent();
        this.rightOutput.forgetSent();
        for (const button of this.buttons) button.pressedSent = false;
    };
}

export function installTouchControlsOverlay<E extends TouchOverlayElement>(page: TouchOverlayPage<E>, sink: InputEventSink): TouchControlsOverlay<E> {
    const overlay = new TouchControlsOverlay(page, sink);
    overlay.install();
    return overlay;
}
