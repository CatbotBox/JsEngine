import {describe, expect, test} from "../../engine/testing/harness";
import {padAxis, padConnected, padDown, padUp} from "../../engine/testing/inputEvents";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TOUCH_CONTROLS_PAD} from "../../engine/input/touchControlsCommands";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroMode} from "../../engine/input/touchControlsGyro";
import {TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {TouchStickStyle} from "../../engine/input/touchControlsStickStyle";
import {TouchControlsVisibility} from "../../engine/input/touchControlsVisibility";
import {HALF} from "../../engine/math/units";
import {NO_SAFE_AREA_INSETS} from "./safeAreaInsets";
import type {SafeAreaInsets} from "./safeAreaInsets";
import {FakeDomTarget} from "./testing/fakeDomTarget";
import {gyroLayout, touchLayout} from "./testing/touchLayouts";
import {TouchDeviceKind} from "./touchControlsDom";
import type {TouchOrientationSensor, TouchOverlayElement, TouchOverlayFocusOptions, TouchOverlayPage, TouchOverlayRect, TouchOverlaySize} from "./touchControlsDom";
import {installTouchControlsOverlay, TILT_BROWSER_ANSWER_PREFIX, TILT_DENIED_TITLE, TILT_HELP_ANDROID, TILT_HELP_ANDROID_PREFIX, TILT_HELP_APPLE, TILT_HELP_APPLE_PREFIX, TILT_HELP_DISMISS, TILT_NOT_ASKED_TITLE, TOUCH_CONTROLS_PAD_ID} from "./touchControlsOverlay";
import type {TouchControlsOverlay} from "./touchControlsOverlay";
import {NO_RESERVED_AREA} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {touchControlSizesOf} from "./touchControlsSizes";
import {TOUCH_CONTROLS_CLASSES, TOUCH_CONTROLS_SIZE_PROPERTIES, TOUCH_CONTROLS_STYLE_SHEET} from "./touchControlsStyle";
import {stickDeflectionInto} from "./touchStick";
import {LEVER_TRAVEL_FRACTION} from "./touchTrackLevers";
import {CONTAINER_RECT, FakeElement, FakePage, LANDSCAPE, STICK_RECT} from "./testing/fakeTouchPage";
import {NO_TILT_READINGS_LABEL, TILT_BLOCKED_LABEL, TILT_LABEL, TILT_ON_LABEL, UNGRANTED_READING_WAIT_MS} from "./touchTiltToggle";

const STICK_RADIUS_PX = 50;
const LANDSCAPE_RECT: TouchOverlayRect = {left: 0, top: 0, width: 800, height: 400};
const PORTRAIT: TouchOverlaySize = {widthPx: 400, heightPx: 800};
const RESERVED_PX = 140;
const COLUMNS: ReservedTouchArea = {leftPx: RESERVED_PX, rightPx: RESERVED_PX, bottomPx: 0};
const BAND: ReservedTouchArea = {leftPx: 0, rightPx: 0, bottomPx: RESERVED_PX};
const LANDSCAPE_INSETS: SafeAreaInsets = {leftPx: 59, topPx: 0, rightPx: 47, bottomPx: 21};
const PORTRAIT_INSETS: SafeAreaInsets = {leftPx: 0, topPx: 59, rightPx: 0, bottomPx: 34};
const INSET_COLUMNS: ReservedTouchArea = {leftPx: RESERVED_PX + 59, rightPx: RESERVED_PX + 47, bottomPx: 0};
const INSET_BAND: ReservedTouchArea = {leftPx: 0, rightPx: 0, bottomPx: RESERVED_PX + 34};
const FINGER = 1;
const OTHER_FINGER = 2;
const FULL_PUSH_PX = STICK_RADIUS_PX * 0.7;
const DIAGONAL = Math.SQRT1_2;
const EPSILON_DIGITS = 6;
const FAR_PX = 400;
const COARSE = true;
const FINE = false;
const TOUCH = "touch";
const MOUSE = "mouse";
const {LeftX, LeftY, RightX, RightY, TiltX, TiltY} = GamepadAxis;
const {South, Start} = GamepadButton;
const CLASSES = TOUCH_CONTROLS_CLASSES;
const BUTTONS = [{button: South, label: "SOUTH"}, {button: Start, label: "START"}];
const BESIDE: Partial<TouchControlsLayout> = {placement: TouchControlsPlacement.Beside, buttons: BUTTONS};

class FakePointerEvent {
    public prevented = false;
    public stopped = false;

    public constructor(public readonly pointerId: number, public readonly clientX: number, public readonly clientY: number, public readonly pointerType: string) {
    }

    public preventDefault(): void {
        this.prevented = true;
    }

    public stopPropagation(): void {
        this.stopped = true;
    }
}

function point(element: FakeElement, type: string, finger = FINGER, offsetX = 0, offsetY = 0, pointerType = TOUCH): FakePointerEvent {
    return element.dispatch(type, new FakePointerEvent(finger, STICK_RECT.left + STICK_RADIUS_PX + offsetX, STICK_RECT.top + STICK_RADIUS_PX + offsetY, pointerType));
}

function push(stick: FakeElement, offsetX: number, offsetY = 0): void {
    point(stick, "pointerdown");
    point(stick, "pointermove", FINGER, offsetX, offsetY);
}

interface Installed {
    readonly page: FakePage;
    readonly events: InputEvent[];
    readonly overlay: TouchControlsOverlay<FakeElement>;
    padEvents(): InputEvent[];
}

function installed(layoutOrNone?: Partial<TouchControlsLayout>, coarse: boolean = COARSE, sensor?: TouchOrientationSensor): Installed {
    const page = new FakePage(coarse), events: InputEvent[] = [];
    page.sensor = sensor;
    const overlay = installTouchControlsOverlay(page, {enqueue: event => events.push(event)});
    if (layoutOrNone !== undefined) overlay.applyLayout(touchLayout(layoutOrNone));
    return {page, events, overlay, padEvents: () => events.filter(event => event.type === "gamepadAxis" || event.type === "gamepadButton")};
}

function installedOnLandscape(coarse: boolean = COARSE): Installed {
    const result = installed(undefined, coarse);
    result.page.turnTo(LANDSCAPE);
    result.overlay.applyLayout(touchLayout(BESIDE));
    return result;
}

function touchPage(page: FakePage): void {
    page.view.dispatch("pointerdown", {pointerType: TOUCH});
}

function axis(which: GamepadAxis, value: number): InputEvent {
    return padAxis(which, value, TOUCH_CONTROLS_PAD);
}

const CONNECTED = padConnected(TOUCH_CONTROLS_PAD, TOUCH_CONTROLS_PAD_ID);
const DISCONNECTED: InputEvent = {type: "gamepadDisconnected", pad: TOUCH_CONTROLS_PAD};

test("a stick with no size, or a non-finite offset, is centered", () => {
    expect(stickDeflectionInto(FAR_PX, FAR_PX, 0, {x: 1, y: 1})).toEqual({x: 0, y: 0});
    expect(stickDeflectionInto(Number.NaN, 0, STICK_RADIUS_PX, {x: 1, y: 1})).toEqual({x: 0, y: 0});
});

test("a button that gets another label keeps the stick and the finger on it", () => {
    const {page, overlay, padEvents} = installed({buttons: BUTTONS}), stick = page.shownWithClass(CLASSES.leftStick)[0], root = page.overlay;
    push(stick, FULL_PUSH_PX);
    point(page.button("SOUTH"), "pointerdown", OTHER_FINGER);
    const before = padEvents().length;
    overlay.applyLayout(touchLayout({buttons: [{button: South, label: "STRIKE"}, BUTTONS[1]]}));
    expect([page.overlay === root, page.button("STRIKE").textContent, padEvents().length]).toEqual([true, "STRIKE", before]);
});

describe("TouchControlsOverlay visibility", () => {
    test("Auto shows at once where the primary pointer is coarse: one connect, the style sheet, the opacity and the container's rect", () => {
        const {page, events} = installed({opacity: 0.25});
        expect(events).toEqual([CONNECTED]);
        expect(page.styleSheets.map(sheet => sheet.textContent)).toEqual([TOUCH_CONTROLS_STYLE_SHEET]);
        expect([...page.overlay!.properties]).toEqual([["opacity", "0.25"], ["left", "0px"], ["top", "10px"], ["width", "640px"], ["height", "400px"]]);
    });

    test("Auto on a fine pointer shows nothing and keeps the whole area until the first touch anywhere on the page", () => {
        const {page, events} = installedOnLandscape(FINE);
        page.view.dispatch("pointerdown", {pointerType: MOUSE});
        expect([page.overlay, events, page.reservations]).toEqual([undefined, [], []]);
        touchPage(page);
        expect([page.overlay !== undefined, events, page.reservations]).toEqual([true, [CONNECTED], [COLUMNS]]);
        expect(page.view.listenersOf("pointerdown")[0].options).toEqual({capture: true, passive: true});
    });

    test("Always shows on a fine pointer, Never never shows; switching to Never or removing the layout hides and disconnects", () => {
        const always = installed({visibility: TouchControlsVisibility.Always}, FINE);
        expect(always.page.overlay).toBeDefined();
        always.overlay.applyLayout(touchLayout({visibility: TouchControlsVisibility.Never}));
        expect([always.page.overlay, always.events]).toEqual([undefined, [CONNECTED, DISCONNECTED]]);
        expect(installed({visibility: TouchControlsVisibility.Never}).events).toEqual([]);
        const removed = installed();
        removed.overlay.play({kind: "showLayout", layout: touchLayout()});
        removed.overlay.play({kind: "remove"});
        expect([removed.page.overlay, removed.events]).toEqual([undefined, [CONNECTED, DISCONNECTED]]);
    });

    test("a switch to other input hides Auto controls and gives the view its whole area back until the next touch, also through a new layout", () => {
        const {page, events, overlay} = installedOnLandscape();
        overlay.play({kind: "switchedFromTouch"});
        expect([page.overlay, page.reservations.at(-1), page.container.rect]).toEqual([undefined, NO_RESERVED_AREA, LANDSCAPE_RECT]);
        overlay.applyLayout(touchLayout({...BESIDE, rightStick: true}));
        expect(page.overlay).toBeUndefined();
        touchPage(page);
        expect([page.overlay !== undefined, page.reservations.at(-1), events]).toEqual([true, COLUMNS, [CONNECTED, DISCONNECTED, CONNECTED]]);
    });

    test("a switch to other input changes nothing for Always, nor for a fine pointer that waits for its first touch", () => {
        const always = installed({visibility: TouchControlsVisibility.Always}, FINE), fine = installed({}, FINE);
        for (const {overlay} of [always, fine]) overlay.play({kind: "switchedFromTouch"});
        expect([always.page.overlay !== undefined, fine.page.overlay]).toEqual([true, undefined]);
        touchPage(fine.page);
        expect(fine.page.overlay).toBeDefined();
    });

    test("a new layout while shown rebuilds the controls without connecting again", () => {
        const {page, events, overlay} = installed({});
        overlay.applyLayout(touchLayout({rightStick: true}));
        expect(page.mounted.map(root => root.removed)).toEqual([true, false]);
        expect([page.shownWithClass(CLASSES.stick).length, page.styleSheets.length, events]).toEqual([2, 1, [CONNECTED]]);
    });

    test("uninstall disconnects and removes the overlay, the style sheet and every page listener", () => {
        const {page, events, overlay} = installed({});
        overlay.uninstall();
        expect(events).toEqual([CONNECTED, DISCONNECTED]);
        expect([page.overlay, page.styleSheets[0].removed, page.view.registrations, page.container.registrations]).toEqual([undefined, true, [], []]);
    });

    test("a stick shows its label inside its ring, and buttons sit above the right stick when there is one", () => {
        const {page, overlay} = installed({leftStickLabel: "MOVE", buttons: BUTTONS});
        expect(page.shownWithClass(CLASSES.buttonsAboveStick)).toEqual([]);
        overlay.applyLayout(touchLayout({leftStickLabel: "MOVE", buttons: BUTTONS, rightStick: true}));
        expect(page.shownWithClass(CLASSES.buttonsAboveStick).map(({className}) => className)).toEqual([`${CLASSES.buttons} ${CLASSES.buttonsAboveStick}`]);
        const labelsIn = (stickClass: string) => page.shownWithClass(stickClass)[0].children.filter(({className}) => className === CLASSES.stickLabel).map(({textContent}) => textContent);
        expect([labelsIn(CLASSES.leftStick), labelsIn(CLASSES.rightStick)]).toEqual([["MOVE"], []]);
    });
});

test("South is bigger where no right stick needs the room", () => {
    const mainLabels = [{}, {rightStick: true}].map(layout => installed({buttons: BUTTONS, ...layout}).page.shownWithClass(CLASSES.mainButton).map(({textContent}) => textContent));
    expect(mainLabels).toEqual([["SOUTH"], []]);
});

test("the pause button stands apart from the group of the other buttons", () => {
    const {page} = installed({buttons: BUTTONS}), labelsOf = (elements: readonly FakeElement[]) => elements.map(({textContent}) => textContent);
    expect([labelsOf(page.shownWithClass(CLASSES.buttons)[0].children), labelsOf(page.shownWithClass(CLASSES.pauseButton))]).toEqual([["SOUTH"], ["START"]]);
});

describe("TouchControlsOverlay placement", () => {
    function rootBox(page: FakePage): (string | undefined)[] {
        return ["left", "top", "width", "height"].map(name => page.overlay!.properties.get(name));
    }

    test("Overlay follows the container when the view turns, never touches it and sets no px sizes", () => {
        const {page} = installed({});
        page.container.rect = LANDSCAPE_RECT;
        page.view.dispatch("orientationchange");
        expect([rootBox(page), page.reservations, page.overlay!.properties.has(TOUCH_CONTROLS_SIZE_PROPERTIES.column)]).toEqual([["0px", "0px", "800px", "400px"], [], false]);
    });

    test("over the picture the sticks reach wide, beside it they don't", () => {
        expect(installed({}).page.overlay!.classes.has(CLASSES.wideReach)).toBe(true);
        expect(installedOnLandscape().page.overlay!.classes.has(CLASSES.wideReach)).toBe(false);
    });

    test("a stick leaves out the places of the interface, also after a new layout and a resize, until they are gone", () => {
        const {page, overlay} = installed({}), {left, top, width, height} = CONTAINER_RECT, holeIn = (): string | undefined => page.stick.properties.get("clip-path");
        expect(holeIn()).toBe("none");
        const button = {left: (STICK_RECT.left + 10 - left) / width, top: (STICK_RECT.top + 20 - top) / height, width: 30 / width, height: 80 / height};
        overlay.play({kind: "interfaceRects", rects: [button]});
        const around = 'path("M0 0h100v20h-100ZM0 20h10v80h-10ZM40 20h60v80h-60Z")';
        expect(holeIn()).toBe(around);
        overlay.applyLayout(touchLayout({opacity: HALF}));
        expect(holeIn()).toBe(around);
        overlay.play({kind: "interfaceRects", rects: [{left: 0, top: 0, width: 1, height: 1}]});
        expect(holeIn()).toBe('path("M0 0Z")');
        overlay.play({kind: "interfaceRects", rects: []});
        expect(holeIn()).toBe("none");
    });

    test("Beside on a landscape container holds the controls in a column each side: the container shrinks, the overlay covers the whole area, and the sizes are px of the viewport", () => {
        const {page} = installedOnLandscape();
        expect(page.reservations).toEqual([COLUMNS]);
        expect([rootBox(page), page.overlay!.classes.has(CLASSES.columns)]).toEqual([["0px", "0px", "800px", "400px"], true]);
        const {stickPx, buttonPx, gapPx} = touchControlSizesOf(LANDSCAPE.widthPx, LANDSCAPE.heightPx), {stick, button, gap, column} = TOUCH_CONTROLS_SIZE_PROPERTIES;
        expect([stick, button, gap, column].map(name => page.overlay!.properties.get(name))).toEqual([stickPx, buttonPx, gapPx, RESERVED_PX].map(px => `${px}px`));
    });

    test("turning to portrait moves the controls to a band below, and back to columns on turning again", () => {
        const {page} = installedOnLandscape();
        page.turnTo(PORTRAIT);
        page.view.dispatch("orientationchange");
        expect([page.reservations.at(-1), rootBox(page), page.overlay!.classes.has(CLASSES.columns)]).toEqual([BAND, ["0px", "0px", "400px", "800px"], false]);
        page.turnTo(LANDSCAPE);
        page.view.dispatch("resize");
        expect([page.reservations.at(-1), rootBox(page)]).toEqual([COLUMNS, ["0px", "0px", "800px", "400px"]]);
    });

    test("OverlayInLandscape lies over the picture with tilt above the stick, and moves to a band below on turning to portrait", () => {
        const {page, overlay} = installedOnLandscape();
        const tiltIsAboveStick = (): boolean => page.overlay!.classes.has(CLASSES.tiltAboveStick);
        overlay.applyLayout(touchLayout({...BESIDE, placement: TouchControlsPlacement.OverlayInLandscape}));
        expect([page.reservations.at(-1), tiltIsAboveStick()]).toEqual([NO_RESERVED_AREA, true]);
        page.turnTo(PORTRAIT);
        page.view.dispatch("orientationchange");
        expect([page.reservations.at(-1), tiltIsAboveStick()]).toEqual([BAND, false]);
    });

    test("a resize that keeps the area, or a new layout, leaves the container alone", () => {
        const {page, overlay} = installedOnLandscape();
        page.view.dispatch("resize");
        overlay.applyLayout(touchLayout({...BESIDE, opacity: 1}));
        expect(page.reservations.length).toBe(1);
    });

    test("a container that changes its size without a resize event moves the controls along, until the overlay is gone", () => {
        const {page, overlay} = installedOnLandscape();
        page.turnTo(PORTRAIT);
        for (const changed of page.sizeListeners) changed();
        expect([page.reservations.at(-1), rootBox(page)]).toEqual([BAND, ["0px", "0px", "400px", "800px"]]);
        overlay.uninstall();
        expect(page.sizeListeners.size).toBe(0);
    });

    test("hiding the controls, or switching to Overlay, gives the container its whole area back", () => {
        for (const layout of [{...BESIDE, visibility: TouchControlsVisibility.Never}, {buttons: BUTTONS}]) {
            const {page, overlay} = installedOnLandscape();
            overlay.applyLayout(touchLayout(layout));
            expect([page.reservations.at(-1), page.container.rect]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT]);
        }
    });
});

describe("TouchControlsOverlay beside covered screen edges", () => {
    function installedWithInsets(insets: SafeAreaInsets): Installed {
        const result = installed();
        result.page.insets = insets;
        result.page.turnTo(LANDSCAPE);
        result.overlay.applyLayout(touchLayout(BESIDE));
        return result;
    }

    function turned(page: FakePage, viewport: TouchOverlaySize, insets: SafeAreaInsets): void {
        page.insets = insets;
        page.turnTo(viewport);
        page.view.dispatch("orientationchange");
    }

    function columnWidths(page: FakePage): (string | undefined)[] {
        const {column, rightColumn} = TOUCH_CONTROLS_SIZE_PROPERTIES;
        return [column, rightColumn].map(name => page.overlay!.properties.get(name));
    }

    function overlaySize(page: FakePage): (string | undefined)[] {
        return ["left", "width", "height"].map(name => page.overlay!.properties.get(name));
    }

    test("each column is wider by its own side's inset, and the overlay still covers the whole area", () => {
        const {page} = installedWithInsets(LANDSCAPE_INSETS);
        expect([page.reservations, columnWidths(page), overlaySize(page)]).toEqual([[INSET_COLUMNS], ["199px", "187px"], ["0px", "800px", "400px"]]);
    });

    test("an inset on one side widens that column only, also when the phone turns the notch to the other side", () => {
        const {page} = installedWithInsets({...NO_SAFE_AREA_INSETS, leftPx: 30});
        expect(columnWidths(page)).toEqual(["170px", "140px"]);
        turned(page, LANDSCAPE, {...NO_SAFE_AREA_INSETS, rightPx: 30});
        expect([columnWidths(page), page.reservations.at(-1), overlaySize(page)]).toEqual([["140px", "170px"], {...COLUMNS, rightPx: 170}, ["0px", "800px", "400px"]]);
    });

    test("turning from upright to landscape and back takes the new insets and leaves none of the old ones", () => {
        const {page} = installedWithInsets(LANDSCAPE_INSETS);
        for (let turn = 0; turn < 2; turn++) {
            turned(page, PORTRAIT, PORTRAIT_INSETS);
            expect([page.reservations.at(-1), columnWidths(page), overlaySize(page)]).toEqual([INSET_BAND, ["0px", "0px"], ["0px", "400px", "800px"]]);
            turned(page, LANDSCAPE, LANDSCAPE_INSETS);
            expect([page.reservations.at(-1), columnWidths(page), overlaySize(page)]).toEqual([INSET_COLUMNS, ["199px", "187px"], ["0px", "800px", "400px"]]);
        }
    });

    test("insets that arrive with a later resize are taken then", () => {
        const {page} = installedWithInsets(NO_SAFE_AREA_INSETS);
        page.insets = LANDSCAPE_INSETS;
        page.view.dispatch("resize");
        expect(page.reservations).toEqual([COLUMNS, INSET_COLUMNS]);
    });

    test("hiding the controls gives the container its whole area back, and showing them again takes the insets of that moment", () => {
        const {page, overlay} = installedWithInsets(LANDSCAPE_INSETS);
        overlay.play({kind: "switchedFromTouch"});
        expect([page.reservations.at(-1), page.container.rect]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT]);
        page.insets = NO_SAFE_AREA_INSETS;
        touchPage(page);
        expect(page.reservations.at(-1)).toEqual(COLUMNS);
    });

    test("a chosen size is the controls' part of each column", () => {
        const {page, overlay} = installedWithInsets(LANDSCAPE_INSETS);
        overlay.applyLayout(touchLayout({...BESIDE, reservedCssPx: 90}));
        expect(columnWidths(page)).toEqual(["149px", "137px"]);
    });
});

describe("TouchControlsOverlay sticks", () => {
    test("the left stick starts where the finger lands: a drag from there sends its share of a full push, and lifting centers the stick", () => {
        const {page, padEvents} = installed({}), {stick, ring} = page;
        const down = point(stick, "pointerdown", FINGER, STICK_RADIUS_PX);
        expect(padEvents()).toEqual([]);
        expect(ring.properties.get("transform")).toBe(`translate(${STICK_RADIUS_PX}px, 0px)`);
        point(stick, "pointermove", FINGER, STICK_RADIUS_PX, FULL_PUSH_PX * HALF);
        point(stick, "pointermove", FINGER, STICK_RADIUS_PX, FULL_PUSH_PX);
        point(stick, "pointerup");
        expect(padEvents()).toEqual([axis(LeftY, HALF), axis(LeftY, 1), axis(LeftY, 0)]);
        expect([down.prevented, down.stopped, stick.captures]).toEqual([true, true, [FINGER]]);
        expect([ring, ...ring.children].map(element => element.properties.get("transform"))).toEqual(["none", "none"]);
    });

    test("the right stick keeps its center, so a finger that lands beside it pushes at once", () => {
        const {page, padEvents} = installed({leftStick: false, rightStick: true});
        point(page.stick, "pointerdown", FINGER, -FULL_PUSH_PX * HALF);
        expect(padEvents()).toEqual([axis(RightX, -HALF)]);
        expect(page.ring.properties.get("transform")).toBe("translate(0px, 0px)");
    });

    test("a stick follows a finger that leaves its ring, so the way back starts at the finger", () => {
        for (const [layout, axisX] of [[{}, LeftX], [{leftStick: false, rightStick: true}, RightX]] as const) {
            const {page, padEvents} = installed(layout);
            push(page.stick, FAR_PX);
            expect(page.ring.properties.get("transform")).toBe(`translate(${FAR_PX - STICK_RADIUS_PX}px, 0px)`);
            point(page.stick, "pointermove", FINGER, FAR_PX - STICK_RADIUS_PX - FULL_PUSH_PX);
            expect(padEvents()).toEqual([axis(axisX, 1), axis(axisX, -1)]);
        }
    });

    test("the right stick sends the right axes, on the unit circle for a diagonal", () => {
        const {page, padEvents} = installed({leftStick: false, rightStick: true});
        point(page.stick, "pointerdown", FINGER, FAR_PX, FAR_PX);
        const sent = padEvents() as {readonly axis: GamepadAxis, readonly value: number}[];
        expect(sent.map(event => event.axis)).toEqual([RightX, RightY]);
        for (const event of sent) expect(event.value).toBeCloseTo(DIAGONAL, EPSILON_DIGITS);
    });

    test("a cancelled or lost pointer centers the stick, once; a second finger on a held stick is ignored", () => {
        for (const ends of [["pointercancel", "lostpointercapture"], ["lostpointercapture", "pointerup"]]) {
            const {page, padEvents} = installed({}), {stick} = page;
            push(stick, FAR_PX);
            point(stick, "pointerdown", OTHER_FINGER, -FAR_PX);
            point(stick, "pointermove", OTHER_FINGER, -FAR_PX);
            point(stick, ends[0]);
            expect(padEvents()).toEqual([axis(LeftX, 1), axis(LeftX, 0)]);
            point(stick, ends[1]);
            expect(padEvents().length).toBe(2);
        }
    });

    test("after the container loses focus the engine has released the pad, so a held stick sends its position again", () => {
        for (const [layout, axisX] of [[{}, LeftX], [{leftStick: false, rightStick: true}, RightX]] as const) {
            const {page, padEvents} = installed(layout);
            push(page.stick, FAR_PX);
            page.container.dispatch("focusout", {relatedTarget: null});
            point(page.stick, "pointermove", FINGER, FAR_PX);
            expect(padEvents()).toEqual([axis(axisX, 1), axis(axisX, 1)]);
        }
    });
});

describe("TouchControlsOverlay buttons", () => {
    test("a stick finger and a button finger work at once, each released by its own pointer", () => {
        const {page, padEvents} = installed({buttons: BUTTONS}), {stick} = page, south = page.button("SOUTH");
        push(stick, FAR_PX);
        point(south, "pointerdown", OTHER_FINGER);
        expect(south.classes.has(CLASSES.pressed)).toBe(true);
        point(stick, "pointermove", FINGER, FAR_PX - STICK_RADIUS_PX, FAR_PX);
        point(south, "pointerup", FINGER);
        point(south, "pointerup", OTHER_FINGER);
        point(stick, "pointerup");
        expect(padEvents()).toEqual([axis(LeftX, 1), padDown(South, TOUCH_CONTROLS_PAD), axis(LeftX, 0), axis(LeftY, 1), padUp(South, TOUCH_CONTROLS_PAD), axis(LeftY, 0)]);
        expect([south.captures, south.classes.has(CLASSES.pressed)]).toEqual([[OTHER_FINGER], false]);
    });

    test("two fingers on one button press it once and release it with the last; a cancel releases too", () => {
        const {page, padEvents} = installed({buttons: BUTTONS}), start = page.button("START");
        point(start, "pointerdown");
        point(start, "pointerdown", OTHER_FINGER);
        point(start, "pointerup");
        expect(padEvents()).toEqual([padDown(Start, TOUCH_CONTROLS_PAD)]);
        point(start, "pointercancel", OTHER_FINGER);
        point(start, "lostpointercapture", OTHER_FINGER);
        expect(padEvents()).toEqual([padDown(Start, TOUCH_CONTROLS_PAD), padUp(Start, TOUCH_CONTROLS_PAD)]);
    });

    test("held controls are released when the layout changes", () => {
        const {page, padEvents, overlay} = installed({buttons: BUTTONS});
        point(page.button("SOUTH"), "pointerdown", OTHER_FINGER);
        push(page.stick, -FAR_PX);
        overlay.applyLayout(touchLayout());
        expect(padEvents().slice(2)).toEqual([axis(LeftX, 0), padUp(South, TOUCH_CONTROLS_PAD)]);
    });
});

describe("TouchControlsOverlay focus", () => {
    test("overlay touches keep the browser's default from taking the page's focus", () => {
        const root = installed({}).page.overlay!;
        expect(["mousedown", "touchstart"].map(type => [point(root, type).prevented, root.listenersOf(type)[0].options?.passive])).toEqual([[true, false], [true, false]]);
    });

    test("focus goes back, without scrolling, to the element that had it only if it left the container during the touch", () => {
        const {page} = installed({buttons: BUTTONS});
        for (const control of [page.stick, page.button("SOUTH")]) {
            page.active = page.canvas;
            point(control, "pointerdown");
            point(control, "pointerup");
            expect(page.focuses).toEqual([]);
            point(control, "pointerdown");
            page.active = {};
            point(control, "pointerup");
            expect(page.focuses.splice(0)).toEqual([{preventScroll: true}]);
        }
    });
});

const LEFT_GYRO = {gyro: gyroLayout({mode: TouchGyroMode.Button})};
const NEUTRAL_BETA = 0;
const NEUTRAL_GAMMA = 0;
const PAST_FULL_DEGREES = 30;
const HALF_TILT_DEGREES = DEFAULT_GYRO_DEADZONE_DEGREES + (DEFAULT_GYRO_FULL_TILT_DEGREES - DEFAULT_GYRO_DEADZONE_DEGREES) * HALF;

async function settled(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

class FakeSensor implements TouchOrientationSensor {
    public asked = 0;

    public constructor(private readonly answer: string) {
    }

    public requestPermission(): Promise<string> {
        this.asked++;
        return Promise.resolve(this.answer);
    }
}

interface TiltInstalled extends Installed {
    tap(): void;
    tiltTo(betaOffset: number, gammaOffset: number): void;
    listening(): boolean;
    toggleHas(className: string): boolean;
}

function tiltInstalled(sensor: TouchOrientationSensor = {}): TiltInstalled {
    const result = installed(LEFT_GYRO, COARSE, sensor), {page} = result;
    return {
        ...result,
        tap: () => {
            for (const type of ["pointerdown", "pointerup", "click"]) point(page.tilt, type);
        },
        tiltTo: (betaOffset, gammaOffset) => void page.view.dispatch("deviceorientation", {beta: NEUTRAL_BETA + betaOffset, gamma: NEUTRAL_GAMMA + gammaOffset}),
        listening: () => page.view.listenersOf("deviceorientation").length > 0,
        toggleHas: className => page.tilt.classes.has(className),
    };
}

describe("TouchControlsOverlay tilt", () => {
    test("the TILT toggle shows only when tilt is by button and the page has orientation events", () => {
        const labels = [installed(LEFT_GYRO), installed({}, COARSE, {}), tiltInstalled()].map(({page}) => page.shownWithClass(CLASSES.tilt).map(({textContent}) => textContent));
        expect(labels).toEqual([[], [], [TILT_LABEL]]);
    });

    test("a tap turns tilt on without a prompt where none exists: the first reading is neutral, later ones drive the stick; another tap centres it and stops listening", () => {
        const {padEvents, tap, tiltTo, listening, toggleHas} = tiltInstalled();
        tap();
        expect([listening(), toggleHas(CLASSES.tiltOn)]).toEqual([true, true]);
        tiltTo(0, 0);
        expect(padEvents()).toEqual([]);
        tiltTo(PAST_FULL_DEGREES, 0);
        tiltTo(HALF_TILT_DEGREES, 0);
        tap();
        expect(padEvents()).toEqual([axis(TiltY, 1), axis(TiltY, HALF), axis(TiltY, 0)]);
        expect([listening(), toggleHas(CLASSES.tiltOn)]).toEqual([false, false]);
    });

    test("the toggle says whether tilt is off, on, on without any readings, or blocked", async () => {
        const {page, tap, tiltTo} = tiltInstalled(), shown = [page.tilt.textContent];
        tap();
        shown.push(page.tilt.textContent);
        tiltTo(0, 0);
        shown.push(page.tilt.textContent);
        tap();
        shown.push(page.tilt.textContent);
        expect(shown).toEqual([TILT_LABEL, NO_TILT_READINGS_LABEL, TILT_ON_LABEL, TILT_LABEL]);
        const blocked = tiltInstalled(new FakeSensor("denied"));
        blocked.tap();
        await settled();
        blocked.page.runTimers();
        expect(blocked.page.tilt.textContent).toBe(TILT_BLOCKED_LABEL);
    });

    test("the toggle leaves a touch its click, which is what lets the browser ask for permission", () => {
        const {page, listening} = tiltInstalled();
        for (const type of ["pointerdown", "touchstart", "pointerup"]) expect([type, point(page.tilt, type).prevented]).toEqual([type, false]);
        expect(listening()).toBe(false);
        point(page.tilt, "click");
        expect(listening()).toBe(true);
    });

    test("a granted permission starts tilt once answered", async () => {
        const sensor = new FakeSensor("granted"), {tap, listening} = tiltInstalled(sensor);
        tap();
        expect(listening()).toBe(false);
        await Promise.resolve();
        expect(listening()).toBe(true);
    });

    const UNGRANTED: readonly (readonly [string, () => Promise<string>, string, string])[] = [
        ["prompt", () => Promise.resolve("prompt"), TILT_DENIED_TITLE, "prompt"],
        ["denied", () => Promise.resolve("denied"), TILT_DENIED_TITLE, "denied"],
        ["a rejection", () => Promise.reject(new DOMException("no user gesture", "NotAllowedError")), TILT_NOT_ASKED_TITLE, "NotAllowedError"],
        ["a throw", () => { throw new TypeError("not available"); }, TILT_NOT_ASKED_TITLE, "TypeError"],
    ];


    for (const [name, requestPermission, title, browserAnswer] of UNGRANTED) {
        test(`after ${name}, readings turn tilt on and no help shows`, async () => {
            const {page, padEvents, tap, tiltTo, listening, toggleHas} = tiltInstalled({requestPermission});
            tap();
            await settled();
            expect([listening(), toggleHas(CLASSES.tiltOn), page.tilt.textContent, page.pendingDelays()]).toEqual([true, false, TILT_LABEL, [UNGRANTED_READING_WAIT_MS]]);
            tiltTo(0, 0);
            expect([toggleHas(CLASSES.tiltOn), page.tilt.textContent, page.pendingDelays(), padEvents()]).toEqual([true, TILT_ON_LABEL, [], []]);
            tiltTo(PAST_FULL_DEGREES, 0);
            expect([padEvents(), noticeTexts(page, CLASSES.noticeTitle)]).toEqual([[axis(TiltY, 1)], []]);
        });

        test(`after ${name} and no readings, tilt stops listening and shows the help with the browser's answer; another tap asks again`, async () => {
            let answer = requestPermission;
            const {page, padEvents, tap, listening, toggleHas} = tiltInstalled({requestPermission: () => answer()});
            tap();
            await settled();
            page.runTimers();
            expect([listening(), toggleHas(CLASSES.tiltUnavailable), page.tilt.textContent, padEvents()]).toEqual([false, true, TILT_BLOCKED_LABEL, []]);
            expect([noticeTexts(page, CLASSES.noticeTitle), noticeTexts(page, CLASSES.noticeSmallPrint)]).toEqual([[title], [TILT_BROWSER_ANSWER_PREFIX + browserAnswer]]);
            const dismiss = page.shownWithClass(CLASSES.noticeDismiss)[0];
            point(dismiss, "pointerdown");
            expect([dismiss.textContent, noticeTexts(page, CLASSES.noticeTitle)]).toEqual([TILT_HELP_DISMISS, []]);
            answer = () => Promise.resolve("granted");
            tap();
            await settled();
            expect([listening(), toggleHas(CLASSES.tiltUnavailable), page.tilt.textContent, page.pendingDelays()]).toEqual([true, false, NO_TILT_READINGS_LABEL, []]);
        });
    }

    test("readings with null values neither turn tilt on nor keep the help away", async () => {
        const {page, padEvents, tap, toggleHas} = tiltInstalled(new FakeSensor("prompt"));
        tap();
        await settled();
        page.view.dispatch("deviceorientation", {beta: null, gamma: null});
        page.view.dispatch("deviceorientation", {beta: NEUTRAL_BETA, gamma: null});
        expect([toggleHas(CLASSES.tiltOn), page.pendingDelays(), padEvents()]).toEqual([false, [UNGRANTED_READING_WAIT_MS], []]);
        page.runTimers();
        expect([page.tilt.textContent, noticeTexts(page, CLASSES.noticeTitle)]).toEqual([TILT_BLOCKED_LABEL, [TILT_DENIED_TITLE]]);
    });

    test("with permission granted or none to ask, no readings keeps NO SENSOR and starts no timer", async () => {
        for (const sensor of [new FakeSensor("granted"), {}]) {
            const {page, tap} = tiltInstalled(sensor);
            tap();
            await settled();
            expect([page.tilt.textContent, page.pendingDelays()]).toEqual([NO_TILT_READINGS_LABEL, []]);
        }
    });

    test("a second tap or removing the controls while waiting for a reading cancels the timer and stops listening", async () => {
        const cancellations: readonly ((installedTilt: TiltInstalled) => void)[] = [({tap}) => tap(), ({overlay}) => overlay.removeLayout()];
        for (const cancel of cancellations) {
            const installedTilt = tiltInstalled(new FakeSensor("prompt")), {page, tap, listening} = installedTilt;
            tap();
            await settled();
            cancel(installedTilt);
            expect([listening(), page.pendingDelays(), noticeTexts(page, CLASSES.noticeTitle)]).toEqual([false, [], []]);
        }
    });

    test("the help shows only the steps for the device in use, and both when the device is unknown", async () => {
        const cases: readonly (readonly [TouchDeviceKind, string[]])[] = [
            [TouchDeviceKind.Apple, [TILT_HELP_APPLE]],
            [TouchDeviceKind.Android, [TILT_HELP_ANDROID]],
            [TouchDeviceKind.Unknown, [TILT_HELP_APPLE_PREFIX + TILT_HELP_APPLE, TILT_HELP_ANDROID_PREFIX + TILT_HELP_ANDROID]],
        ];
        for (const [device, steps] of cases) {
            const {page, tap} = tiltInstalled(new FakeSensor("denied"));
            page.device = device;
            tap();
            await settled();
            page.runTimers();
            expect(noticeTexts(page, CLASSES.noticeDetail)).toEqual(steps);
        }
    });

    test("an answer arriving after the controls were removed starts nothing", async () => {
        const {overlay, tap, listening} = tiltInstalled(new FakeSensor("granted"));
        tap();
        overlay.removeLayout();
        await Promise.resolve();
        expect(listening()).toBe(false);
    });

    test("an ungranted answer arriving after the controls were removed starts no listener and no timer", async () => {
        const {page, overlay, tap, listening} = tiltInstalled(new FakeSensor("prompt"));
        tap();
        overlay.removeLayout();
        await settled();
        expect([listening(), page.pendingDelays()]).toEqual([false, []]);
    });

    test("a finger on the tilted stick wins; when it lifts, tilt takes the stick back", () => {
        const {page, padEvents, tap, tiltTo} = tiltInstalled();
        tap();
        tiltTo(0, 0);
        tiltTo(0, PAST_FULL_DEGREES);
        push(page.stick, 0, -FAR_PX);
        tiltTo(PAST_FULL_DEGREES, 0);
        expect(padEvents()).toEqual([axis(TiltX, 1), axis(TiltX, 0), axis(LeftY, -1)]);
        point(page.stick, "pointerup");
        expect(padEvents().slice(3)).toEqual([axis(LeftY, 0), axis(TiltY, 1)]);
    });

    test("turning tilt off while a finger holds the stick leaves the finger's value; lifting then centres", () => {
        const {page, padEvents, tap, tiltTo} = tiltInstalled();
        tap();
        tiltTo(0, 0);
        tiltTo(0, PAST_FULL_DEGREES);
        push(page.stick, FAR_PX);
        tap();
        expect(padEvents()).toEqual([axis(TiltX, 1), axis(TiltX, 0), axis(LeftX, 1)]);
        point(page.stick, "pointerup");
        expect(padEvents().slice(-2)).toEqual([axis(LeftX, 1), axis(LeftX, 0)]);
    });

    test("an orientation change recalibrates: the next reading is the new neutral", () => {
        const {page, padEvents, tap, tiltTo} = tiltInstalled();
        tap();
        tiltTo(0, 0);
        page.view.dispatch("orientationchange");
        tiltTo(PAST_FULL_DEGREES, 0);
        tiltTo(PAST_FULL_DEGREES + HALF_TILT_DEGREES, 0);
        expect(padEvents()).toEqual([axis(TiltY, HALF)]);
    });

    test("a recalibration asked by the game centres tilt at once and takes the next reading as neutral", () => {
        const {overlay, padEvents, tap, tiltTo} = tiltInstalled();
        tap();
        tiltTo(0, 0);
        tiltTo(0, PAST_FULL_DEGREES);
        overlay.play({kind: "recalibrateTilt"});
        tiltTo(0, PAST_FULL_DEGREES);
        expect(padEvents()).toEqual([axis(TiltX, 1), axis(TiltX, 0)]);
    });

    test("removing the layout while tilting centres the stick and removes the orientation listener", () => {
        const {overlay, padEvents, tap, tiltTo, listening} = tiltInstalled();
        tap();
        tiltTo(0, 0);
        tiltTo(0, PAST_FULL_DEGREES);
        overlay.removeLayout();
        expect([listening(), padEvents()]).toEqual([false, [axis(TiltX, 1), axis(TiltX, 0)]]);
    });

    test("tapping the toggle keeps the game's focus", () => {
        const {page} = tiltInstalled();
        const down = point(page.tilt, "pointerdown");
        page.active = {};
        expect([down.prevented, point(page.tilt, "click").prevented, page.focuses]).toEqual([false, false, [{preventScroll: true}]]);
    });
});

describe("TouchControlsOverlay track levers", () => {
    const LEVER_TRAVEL_PX = STICK_RECT.height * LEVER_TRAVEL_FRACTION;
    const LEVERS: Partial<TouchControlsLayout> = {leftStickStyle: TouchStickStyle.TrackLevers, buttons: BUTTONS};

    function leversInstalled(): Installed & {readonly left: FakeElement; readonly right: FakeElement} {
        const result = installed(LEVERS), [left, right] = result.page.shownWithClass(CLASSES.leverZone);
        for (const {label} of BUTTONS) result.page.button(label).rect = {left: 0, top: 0, width: STICK_RADIUS_PX, height: STICK_RADIUS_PX};
        return {...result, left, right};
    }

    test("both levers up drive ahead, one up and one down turn on the spot, and one alone does half of each", () => {
        const cases: readonly (readonly [number, number, number, number])[] = [[1, 1, 0, -1], [-1, -1, 0, 1], [1, -1, 1, 0], [-1, 1, -1, 0], [1, 0, HALF, -HALF], [HALF, HALF, 0, -HALF]];
        for (const [leftPush, rightPush, x, y] of cases) {
            const {left, right, padEvents} = leversInstalled(), sent = new Map([[LeftX, 0], [LeftY, 0]]);
            point(left, "pointerdown", FINGER, 0, -leftPush * LEVER_TRAVEL_PX);
            point(right, "pointerdown", OTHER_FINGER, 0, -rightPush * LEVER_TRAVEL_PX);
            for (const event of padEvents()) if (event.type === "gamepadAxis") sent.set(event.axis, event.value);
            expect([leftPush, rightPush, ...[LeftX, LeftY].map(which => sent.get(which)! + 0)]).toEqual([leftPush, rightPush, x, y]);
            point(left, "pointerup");
            point(right, "pointercancel", OTHER_FINGER);
            for (const event of padEvents()) if (event.type === "gamepadAxis") sent.set(event.axis, event.value);
            expect([sent.get(LeftX)! + 0, sent.get(LeftY)! + 0]).toEqual([0, 0]);
        }
    });

    test("a finger that slides from a lever onto a button presses it while the lever stays pushed", () => {
        const {page, right, padEvents} = leversInstalled();
        page.button("SOUTH").rect = {left: 0, top: 0, width: CONTAINER_RECT.width, height: STICK_RADIUS_PX};
        point(right, "pointerdown", FINGER, 0, -LEVER_TRAVEL_PX);
        const beforeButton = padEvents().length;
        point(right, "pointermove", FINGER, 0, -FAR_PX * HALF - STICK_RECT.top * HALF);
        expect(padEvents().slice(beforeButton)).toEqual([padDown(South, TOUCH_CONTROLS_PAD)]);
        point(right, "pointermove", FINGER, 0, -LEVER_TRAVEL_PX);
        expect(padEvents().slice(beforeButton + 1)).toEqual([padUp(South, TOUCH_CONTROLS_PAD)]);
    });

    test("a finger that slides from a lever over the pause button does not pause", () => {
        const {page, right, padEvents} = leversInstalled();
        page.button("START").rect = {left: 0, top: 0, width: CONTAINER_RECT.width, height: CONTAINER_RECT.height + STICK_RECT.height};
        point(right, "pointerdown");
        point(right, "pointermove", FINGER, 0, -LEVER_TRAVEL_PX);
        expect(padEvents().some(event => event.type === "gamepadButton")).toBe(false);
    });

    test("held levers are released when the layout changes, and the buttons sit above them", () => {
        const {page, left, overlay, padEvents} = leversInstalled();
        expect(page.shownWithClass(CLASSES.buttonsAboveLever).length).toBe(1);
        point(left, "pointerdown", FINGER, 0, -LEVER_TRAVEL_PX);
        overlay.applyLayout(touchLayout());
        expect(padEvents().slice(-2).map(event => event.type === "gamepadAxis" ? event.value : event)).toEqual([0, 0]);
        expect(page.shownWithClass(CLASSES.lever)).toEqual([]);
    });
});

function noticeTexts(page: FakePage, className: string): (string | null)[] {
    return page.shownWithClass(className).map(({textContent}) => textContent);
}

const AUTOMATIC = {gyro: gyroLayout({mode: TouchGyroMode.Automatic}), buttons: BUTTONS};

interface AutomaticInstalled extends TiltInstalled {
    press(): Promise<void>;
    steering(): boolean;
    noReadingsInTime(): void;
    helpShown(): (string | null)[];
}

function automaticInstalled(sensor: TouchOrientationSensor = {}): AutomaticInstalled {
    const result = installed(AUTOMATIC, COARSE, sensor), {page} = result;
    return {
        ...result,
        tap: () => {},
        tiltTo: (betaOffset, gammaOffset) => void page.view.dispatch("deviceorientation", {beta: NEUTRAL_BETA + betaOffset, gamma: NEUTRAL_GAMMA + gammaOffset}),
        listening: () => page.view.listenersOf("deviceorientation").length > 0,
        toggleHas: () => false,
        press: async () => {
            page.view.dispatch("touchend", {});
            page.view.dispatch("click", {});
            await settled();
        },
        steering: () => page.overlay!.classes.has(CLASSES.tiltSteering),
        noReadingsInTime: () => page.runTimers(),
        helpShown: () => noticeTexts(page, CLASSES.noticeTitle),
    };
}

describe("TouchControlsOverlay automatic tilt", () => {
    test("where no permission is needed it listens at once, with no stick and no TILT button, and steers", () => {
        const {page, padEvents, tiltTo, listening, steering} = automaticInstalled();
        expect([listening(), steering(), page.shownWithClass(CLASSES.tilt), page.pendingDelays()]).toEqual([true, true, [], [UNGRANTED_READING_WAIT_MS]]);
        tiltTo(0, 0);
        tiltTo(0, PAST_FULL_DEGREES);
        expect([padEvents(), page.pendingDelays()]).toEqual([[axis(TiltX, 1)], []]);
    });

    test("where permission is needed it asks once, on the first press", async () => {
        const sensor = new FakeSensor("granted"), {page, listening, steering, press} = automaticInstalled(sensor);
        expect([sensor.asked, listening(), steering(), page.pendingDelays()]).toEqual([0, false, true, []]);
        await press();
        await press();
        expect([sensor.asked, listening()]).toEqual([1, true]);
    });

    test("a refusal brings the stick back with the help, once", async () => {
        const sensor = new FakeSensor("denied"), {steering, press, noReadingsInTime, helpShown, listening} = automaticInstalled(sensor);
        await press();
        noReadingsInTime();
        expect([steering(), helpShown(), listening()]).toEqual([false, [TILT_DENIED_TITLE], false]);
        await press();
        expect(sensor.asked).toBe(1);
    });

    test("no readings in time brings the stick back without help, and late readings take it away again", () => {
        const {page, padEvents, tiltTo, steering, noReadingsInTime, helpShown} = automaticInstalled();
        noReadingsInTime();
        expect([steering(), helpShown()]).toEqual([false, []]);
        push(page.stick, FAR_PX);
        tiltTo(0, 0);
        expect([steering(), padEvents()]).toEqual([true, [axis(LeftX, 1), axis(LeftX, 0)]]);
    });

    test("a page without orientation events keeps the stick", () => {
        const {page} = installed(AUTOMATIC);
        expect([page.overlay!.classes.has(CLASSES.tiltSteering), page.stick !== undefined]).toEqual([false, true]);
    });

    test("concealing hides every control and keeps listening; the game's recalibration takes a new neutral", () => {
        const {page, overlay, padEvents, tiltTo, listening} = automaticInstalled();
        tiltTo(0, 0);
        overlay.play({kind: "conceal"});
        expect([page.overlay!.classes.has(CLASSES.concealed), listening()]).toEqual([true, true]);
        overlay.play({kind: "reveal"});
        overlay.play({kind: "recalibrateTilt"});
        tiltTo(0, PAST_FULL_DEGREES);
        expect([page.overlay!.classes.has(CLASSES.concealed), padEvents()]).toEqual([false, []]);
        tiltTo(0, PAST_FULL_DEGREES + HALF_TILT_DEGREES);
        expect(padEvents()).toEqual([axis(TiltX, HALF)]);
    });

    test("after another device took over, a touch starts tilt again without asking again", async () => {
        const sensor = new FakeSensor("granted"), {page, overlay, listening, press} = automaticInstalled(sensor);
        await press();
        overlay.hideUntilTouch();
        expect(listening()).toBe(false);
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect([listening(), sensor.asked]).toEqual([true, 1]);
    });
});
