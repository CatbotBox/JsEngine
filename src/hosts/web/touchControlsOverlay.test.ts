import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems} from "../../engine/core/createSystems";
import {World} from "../../engine/core/world";
import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import {Input} from "../../engine/input/input";
import {NO_MODIFIERS, PointerKind} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {PointerButton} from "../../engine/input/pointerButton";
import {TouchControls, TouchControlsButton} from "../../engine/input/touchControls";
import {readTouchControlsCommand} from "../../engine/input/touchControlsCommandDecoding";
import {TOUCH_CONTROL_SYSTEMS} from "../../engine/input/touchControlSystems";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {TouchControlsGyroLayout, TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroStick} from "../../engine/input/touchControlsGyro";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {TouchControlsOrientation} from "../../engine/input/touchControlsOrientation";
import {TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_PAD} from "../../engine/input/touchControlsCommands";
import {TouchControlsVisibility} from "../../engine/input/touchControlsVisibility";
import {HALF} from "../../engine/math/units";
import type {DomListenerOptions} from "./domInputEvents";
import type {TouchOrientationSensor, TouchOverlayElement, TouchOverlayFocusOptions, TouchOverlayPage, TouchOverlayRect, TouchOverlaySize} from "./touchControlsDom";
import {installTouchControlsOverlay, PORTRAIT_NOTICE_DISMISS, PORTRAIT_NOTICE_TITLE, TOUCH_CONTROLS_PAD_ID} from "./touchControlsOverlay";
import type {TouchControlsOverlay} from "./touchControlsOverlay";
import {NO_RESERVED_AREA} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {touchControlSizesOf} from "./touchControlsSizes";
import {TOUCH_CONTROLS_CLASSES, TOUCH_CONTROLS_SIZE_PROPERTIES, TOUCH_CONTROLS_STYLE_SHEET} from "./touchControlsStyle";
import {stickDeflectionInto} from "./touchStick";
import {TILT_LABEL} from "./touchTiltToggle";

const NO_STICK_LABEL = "";
const STICK_LEFT_PX = 20;
const STICK_TOP_PX = 300;
const STICK_SIZE_PX = 100;
const STICK_RADIUS_PX = STICK_SIZE_PX * HALF;
const STICK_CENTER_X = STICK_LEFT_PX + STICK_RADIUS_PX;
const STICK_CENTER_Y = STICK_TOP_PX + STICK_RADIUS_PX;
const CONTAINER_RECT: TouchOverlayRect = {left: 0, top: 10, width: 640, height: 400};
const RESIZED_RECT: TouchOverlayRect = {left: 0, top: 0, width: 400, height: 640};
const NO_RECT: TouchOverlayRect = {left: 0, top: 0, width: 0, height: 0};
const STICK_FINGER = 1;
const BUTTON_FINGER = 2;
const THIRD_FINGER = 3;
const QUARTER_OPACITY = 0.25;
const DIAGONAL = Math.SQRT1_2;
const FAR_PX = 400;
const COARSE = true;
const FINE = false;
const TOUCH = "touch";
const MOUSE = "mouse";
const NO_FOCUS_CALLS = 0;
const ONE_FOCUS_CALL = 1;
const EPSILON_DIGITS = 6;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const CAPTURING_PASSIVE: DomListenerOptions = {capture: true, passive: true};
const UPRIGHT_DEGREES = 0;
const LANDSCAPE_RECT: TouchOverlayRect = {left: 0, top: 0, width: 800, height: 400};
const LANDSCAPE_VIEWPORT: TouchOverlaySize = {widthPx: 800, heightPx: 400};
const PORTRAIT_VIEWPORT: TouchOverlaySize = {widthPx: 400, heightPx: 800};
const LANDSCAPE_COLUMN_PX = 140;
const PORTRAIT_BAND_PX = 140;
const REAL_PAD = 0;
const NOT_REPEATED = false;
const LANDSCAPE_COLUMNS: ReservedTouchArea = {leftPx: LANDSCAPE_COLUMN_PX, rightPx: LANDSCAPE_COLUMN_PX, bottomPx: 0};
const FIRE_AND_PAUSE = [{button: GamepadButton.South, label: "FIRE"}, {button: GamepadButton.Start, label: "PAUSE"}];
const NO_GYRO: TouchControlsGyroLayout = {
    stick: TouchGyroStick.None,
    fullTiltDegrees: DEFAULT_GYRO_FULL_TILT_DEGREES,
    deadzoneDegrees: DEFAULT_GYRO_DEADZONE_DEGREES,
    xDirection: TouchGyroDirection.Normal,
    yDirection: TouchGyroDirection.Normal,
};

interface Registration {
    readonly type: string;
    readonly listener: (event: never) => void;
    readonly options?: DomListenerOptions;
}

class FakeListeners {
    public readonly registrations: Registration[] = [];

    public addEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        this.registrations.push({type, listener, options});
    }

    public removeEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        const index = this.registrations.findIndex(registration => registration.type === type && registration.listener === listener
            && registration.options?.capture === options?.capture);
        if (index >= 0) this.registrations.splice(index, 1);
    }

    public dispatch<E extends object>(type: string, event: E): E {
        for (const registration of [...this.registrations]) if (registration.type === type) (registration.listener as (event: E) => void)(event);
        return event;
    }
}

class FakeStyle {
    public readonly properties = new Map<string, string>();

    public setProperty(name: string, value: string): void {
        this.properties.set(name, value);
    }
}

class FakeClassList {
    public readonly tokens = new Set<string>();

    public toggle(token: string, force?: boolean): boolean {
        const on = force ?? !this.tokens.has(token);
        if (on) this.tokens.add(token);
        else this.tokens.delete(token);
        return on;
    }
}

class FakeElement extends FakeListeners implements TouchOverlayElement {
    public readonly style = new FakeStyle();
    public readonly classList = new FakeClassList();
    public readonly children: FakeElement[] = [];
    public readonly captures: number[] = [];
    public className = "";
    public textContent: string | null = null;
    public removed = false;
    public rect: TouchOverlayRect = NO_RECT;

    public remove(): void {
        this.removed = true;
    }

    public setPointerCapture(pointerId: number): void {
        this.captures.push(pointerId);
    }

    public getBoundingClientRect(): TouchOverlayRect {
        return this.rect;
    }
}

class FakeFocusable {
    public readonly calls: TouchOverlayFocusOptions[] = [];

    public constructor(private readonly page: FakePage) {
    }

    public focus(options?: TouchOverlayFocusOptions): void {
        if (options !== undefined) this.calls.push(options);
        this.page.active = this;
    }
}

class FakeContainer extends FakeListeners {
    public readonly descendants = new Set<unknown>();
    public rect = CONTAINER_RECT;

    public contains(other: unknown): boolean {
        return other === this || this.descendants.has(other);
    }

    public getBoundingClientRect(): TouchOverlayRect {
        return this.rect;
    }
}

class FakePage implements TouchOverlayPage<FakeElement> {
    public readonly reservations: ReservedTouchArea[] = [];
    public viewport: TouchOverlaySize = {widthPx: CONTAINER_RECT.width, heightPx: CONTAINER_RECT.height + CONTAINER_RECT.top};
    public readonly container = new FakeContainer();
    public readonly view = new FakeListeners();
    public readonly canvas = new FakeFocusable(this);
    public readonly outside = {};
    public readonly mountedOverlays: FakeElement[] = [];
    public readonly styleSheets: FakeElement[] = [];
    public active: unknown = this.canvas;
    public sensor: TouchOrientationSensor | undefined = undefined;
    public angleDegrees = UPRIGHT_DEGREES;

    public constructor(public coarse: boolean) {
        this.container.descendants.add(this.canvas);
    }

    public createElement(): FakeElement {
        return new FakeElement();
    }

    public createStyleSheet(cssText: string): FakeElement {
        const sheet = new FakeElement();
        sheet.textContent = cssText;
        return sheet;
    }

    public append(parent: FakeElement, child: FakeElement): void {
        parent.children.push(child);
    }

    public mountOverlay(root: FakeElement): void {
        this.mountedOverlays.push(root);
    }

    public mountStyleSheet(sheet: FakeElement): void {
        this.styleSheets.push(sheet);
    }

    public activeElement(): unknown {
        return this.active;
    }

    public primaryPointerIsCoarse(): boolean {
        return this.coarse;
    }

    public orientationSensor(): TouchOrientationSensor | undefined {
        return this.sensor;
    }

    public screenAngleDegrees(): number {
        return this.angleDegrees;
    }

    public viewportSize(): TouchOverlaySize {
        return this.viewport;
    }

    public reserveAroundContainer(area: ReservedTouchArea): void {
        const previous = this.reservations.at(-1) ?? NO_RESERVED_AREA, rect = this.container.rect;
        this.container.rect = {
            left: rect.left - previous.leftPx + area.leftPx,
            top: rect.top,
            width: rect.width + previous.leftPx + previous.rightPx - area.leftPx - area.rightPx,
            height: rect.height + previous.bottomPx - area.bottomPx,
        };
        this.reservations.push(area);
    }

    public get overlay(): FakeElement | undefined {
        const last = this.mountedOverlays.at(-1);
        return last === undefined || last.removed ? undefined : last;
    }
}

class FakePointerEvent {
    public prevented = false;
    public stopped = false;

    public constructor(public readonly pointerId: number, public readonly clientX: number, public readonly clientY: number, public readonly pointerType: string = TOUCH) {
    }

    public preventDefault(): void {
        this.prevented = true;
    }

    public stopPropagation(): void {
        this.stopped = true;
    }
}

interface Installed {
    readonly page: FakePage;
    readonly events: InputEvent[];
    readonly overlay: TouchControlsOverlay<FakeElement>;
}

function installed(coarse: boolean = COARSE): Installed {
    const page = new FakePage(coarse);
    const events: InputEvent[] = [];
    const overlay = installTouchControlsOverlay(page, {enqueue: event => events.push(event)});
    return {page, events, overlay};
}

function layoutOf(overrides: Partial<TouchControlsLayout> = {}): TouchControlsLayout {
    return {
        visibility: TouchControlsVisibility.Auto,
        leftStick: true,
        rightStick: false,
        leftStickLabel: NO_STICK_LABEL,
        rightStickLabel: NO_STICK_LABEL,
        opacity: HALF,
        gyro: NO_GYRO,
        placement: TouchControlsPlacement.Overlay,
        reservedCssPx: FIT_RESERVED_TO_CONTROLS,
        orientation: TouchControlsOrientation.Any,
        buttons: [],
        ...overrides,
    };
}

function descendantsOf(root: FakeElement): FakeElement[] {
    return root.children.flatMap(child => [child, ...descendantsOf(child)]);
}

function elementWith(page: FakePage, className: string): FakeElement {
    const found = descendantsOf(page.overlay!).find(element => element.className.split(" ").includes(className));
    if (found === undefined) throw new Error(`no overlay element has the class ${className}`);
    return found;
}

function placedStick(page: FakePage, sideClass: string): FakeElement {
    const stick = elementWith(page, sideClass);
    stick.rect = {left: STICK_LEFT_PX, top: STICK_TOP_PX, width: STICK_SIZE_PX, height: STICK_SIZE_PX};
    return stick;
}

function buttonLabelled(page: FakePage, label: string): FakeElement {
    const found = descendantsOf(page.overlay!).find(element => element.className === TOUCH_CONTROLS_CLASSES.button && element.textContent === label);
    if (found === undefined) throw new Error(`no touch button is labelled ${label}`);
    return found;
}

function padEvents(events: readonly InputEvent[]): InputEvent[] {
    return events.filter(event => event.type === "gamepadAxis" || event.type === "gamepadButton");
}

function axis(axisIndex: GamepadAxis, value: number): InputEvent {
    return {type: "gamepadAxis", pad: TOUCH_CONTROLS_PAD, axis: axisIndex, value};
}

function button(buttonIndex: GamepadButton, pressed: boolean): InputEvent {
    return {type: "gamepadButton", pad: TOUCH_CONTROLS_PAD, button: buttonIndex, pressed, value: pressed ? FULL_PRESS : NO_PRESS};
}

interface LinkedToEngine extends Installed {
    readonly world: World;
    readonly controls: TouchControls;
}

function linkedToEngine(coarse: boolean, rect: TouchOverlayRect = CONTAINER_RECT, viewportOrUndefined?: TouchOverlaySize): LinkedToEngine {
    const page = new FakePage(coarse);
    page.container.rect = rect;
    if (viewportOrUndefined !== undefined) page.viewport = viewportOrUndefined;
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, TOUCH_CONTROL_SYSTEMS);
    const input = world.resources.getOrCreate(Input);
    const events: InputEvent[] = [];
    const overlay = installTouchControlsOverlay(page, {
        enqueue: event => {
            events.push(event);
            input.enqueue(event);
        },
    });
    const reader = new HostCommandReader();
    world.resources.getOrCreate(HostCommands).player = {
        play: batch => {
            reader.reset(batch);
            while (reader.next()) if (reader.channel === TOUCH_CONTROLS_CHANNEL_NAME) overlay.play(readTouchControlsCommand(reader));
        },
    };
    const controls = world.resources.getOrCreate(TouchControls);
    return {page, events, overlay, world, controls};
}

function stepWith(world: World, ...events: InputEvent[]): void {
    const input = world.resources.get(Input);
    for (const event of events) input.enqueue(event);
    world.step();
}

function keyPress(): InputEvent[] {
    return [{type: "keyDown", key: Key.Z, repeat: NOT_REPEATED, ...NO_MODIFIERS}, {type: "keyUp", key: Key.Z, ...NO_MODIFIERS}];
}

function realPadPress(): InputEvent[] {
    return [
        {type: "gamepadButton", pad: REAL_PAD, button: GamepadButton.South, pressed: PRESSED, value: FULL_PRESS},
        {type: "gamepadButton", pad: REAL_PAD, button: GamepadButton.South, pressed: RELEASED, value: NO_PRESS},
    ];
}

function touchButton(button: GamepadButton, label: string): TouchControlsButton {
    const entry = new TouchControlsButton();
    entry.button = button;
    entry.label = label;
    return entry;
}

const CONNECTED: InputEvent = {type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_CONTROLS_PAD_ID, standardMapping: true};
const DISCONNECTED: InputEvent = {type: "gamepadDisconnected", pad: TOUCH_CONTROLS_PAD};
const PRESSED = true;
const RELEASED = false;

describe("stickDeflectionInto", () => {
    test("an offset inside the stick is its fraction of the radius, outside it the direction on the unit circle", () => {
        const into = {x: 0, y: 0};
        expect(stickDeflectionInto(STICK_RADIUS_PX * HALF, -STICK_RADIUS_PX * HALF, STICK_RADIUS_PX, into)).toEqual({x: HALF, y: -HALF});
        expect(stickDeflectionInto(-FAR_PX, 0, STICK_RADIUS_PX, into)).toEqual({x: -1, y: 0});
        const diagonal = stickDeflectionInto(FAR_PX, FAR_PX, STICK_RADIUS_PX, into);
        expect(diagonal.x).toBeCloseTo(DIAGONAL, EPSILON_DIGITS);
        expect(diagonal.y).toBeCloseTo(DIAGONAL, EPSILON_DIGITS);
    });

    test("a stick with no size, or a non-finite offset, is centered", () => {
        expect(stickDeflectionInto(FAR_PX, FAR_PX, 0, {x: 1, y: 1})).toEqual({x: 0, y: 0});
        expect(stickDeflectionInto(Number.NaN, 0, STICK_RADIUS_PX, {x: 1, y: 1})).toEqual({x: 0, y: 0});
    });
});

describe("TouchControlsOverlay visibility", () => {
    test("Auto shows at once where the primary pointer is coarse: one connect, the style sheet, the opacity and the container's rect", () => {
        const {page, events, overlay} = installed(COARSE);
        overlay.applyLayout(layoutOf({opacity: QUARTER_OPACITY}));
        expect(events).toEqual([CONNECTED]);
        expect(page.styleSheets.map(sheet => sheet.textContent)).toEqual([TOUCH_CONTROLS_STYLE_SHEET]);
        const root = page.overlay!;
        expect(root.className).toBe(TOUCH_CONTROLS_CLASSES.root);
        expect([...root.style.properties]).toEqual([["opacity", String(QUARTER_OPACITY)], ["left", "0px"], ["top", "10px"], ["width", "640px"], ["height", "400px"]]);
    });

    test("Auto stays hidden on a fine pointer until the first touch anywhere on the page", () => {
        const {page, events, overlay} = installed(FINE);
        overlay.applyLayout(layoutOf());
        expect([page.overlay, events]).toEqual([undefined, []]);
        page.view.dispatch("pointerdown", {pointerType: MOUSE});
        expect(page.overlay).toBeUndefined();
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect(page.overlay).toBeDefined();
        expect(events).toEqual([CONNECTED]);
        expect(page.view.registrations.find(registration => registration.type === "pointerdown")!.options).toEqual(CAPTURING_PASSIVE);
    });

    test("Always shows on a fine pointer, Never never shows; switching to Never or removing the layout hides and disconnects", () => {
        const always = installed(FINE);
        always.overlay.applyLayout(layoutOf({visibility: TouchControlsVisibility.Always}));
        expect(always.page.overlay).toBeDefined();
        always.overlay.applyLayout(layoutOf({visibility: TouchControlsVisibility.Never}));
        expect(always.page.overlay).toBeUndefined();
        expect(always.events).toEqual([CONNECTED, DISCONNECTED]);
        const never = installed(COARSE);
        never.overlay.applyLayout(layoutOf({visibility: TouchControlsVisibility.Never}));
        expect([never.page.overlay, never.events]).toEqual([undefined, []]);
        const removed = installed(COARSE);
        removed.overlay.play({kind: "showLayout", layout: layoutOf()});
        removed.overlay.play({kind: "remove"});
        expect([removed.page.overlay, removed.events]).toEqual([undefined, [CONNECTED, DISCONNECTED]]);
    });

    test("a new layout while shown rebuilds the controls without connecting again", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const first = page.overlay!;
        overlay.applyLayout(layoutOf({rightStick: true}));
        expect(first.removed).toBe(true);
        expect(descendantsOf(page.overlay!).filter(element => element.className.startsWith(TOUCH_CONTROLS_CLASSES.stick)).length).toBe(2);
        expect(page.styleSheets.length).toBe(1);
        expect(events).toEqual([CONNECTED]);
    });

    test("uninstall disconnects and removes the overlay, the style sheet and every page listener", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf());
        overlay.uninstall();
        expect(events).toEqual([CONNECTED, DISCONNECTED]);
        expect([page.overlay, page.styleSheets[0].removed]).toEqual([undefined, true]);
        expect([page.view.registrations, page.container.registrations]).toEqual([[], []]);
    });

    test("a resize or orientation change moves the overlay over the container again", () => {
        const {page, overlay} = installed();
        overlay.applyLayout(layoutOf());
        page.container.rect = RESIZED_RECT;
        page.view.dispatch("orientationchange", {});
        expect([page.overlay!.style.properties.get("width"), page.overlay!.style.properties.get("height")]).toEqual(["400px", "640px"]);
    });

    test("buttons sit above the right stick when there is one", () => {
        const {page, overlay} = installed();
        const buttons = [{button: GamepadButton.South, label: "A"}];
        overlay.applyLayout(layoutOf({buttons}));
        expect(elementWith(page, TOUCH_CONTROLS_CLASSES.buttons).className).toBe(TOUCH_CONTROLS_CLASSES.buttons);
        overlay.applyLayout(layoutOf({buttons, rightStick: true}));
        expect(elementWith(page, TOUCH_CONTROLS_CLASSES.buttons).className).toBe(`${TOUCH_CONTROLS_CLASSES.buttons} ${TOUCH_CONTROLS_CLASSES.buttonsAboveStick}`);
    });

    test("a stick shows its label inside its ring, and an unlabelled stick shows none", () => {
        const {page, overlay} = installed();
        overlay.applyLayout(layoutOf({rightStick: true, leftStickLabel: "MOVE"}));
        const labels = descendantsOf(page.overlay!).filter(element => element.className === TOUCH_CONTROLS_CLASSES.stickLabel);
        expect(labels.map(label => label.textContent)).toEqual(["MOVE"]);
        expect(descendantsOf(elementWith(page, TOUCH_CONTROLS_CLASSES.leftStick)).includes(labels[0])).toBe(true);
    });
});

const PORTRAIT_PHONE: TouchOverlaySize = {widthPx: 390, heightPx: 844};
const LANDSCAPE_PHONE: TouchOverlaySize = {widthPx: 844, heightPx: 390};
const NOTICE_FINGER = 7;

function portraitNotice(page: FakePage): FakeElement | undefined {
    return page.mountedOverlays.find(element => element.className === TOUCH_CONTROLS_CLASSES.notice && !element.removed);
}

function noticeShown(page: FakePage): boolean {
    return portraitNotice(page)?.classList.tokens.has(TOUCH_CONTROLS_CLASSES.noticeShown) === true;
}

describe("TouchControlsOverlay portrait notice", () => {
    test("a landscape layout tells a portrait view it is best played in landscape, and hides the notice once the view turns", () => {
        const {page, overlay} = installed();
        page.viewport = PORTRAIT_PHONE;
        overlay.applyLayout(layoutOf({orientation: TouchControlsOrientation.Landscape}));
        expect(noticeShown(page)).toBe(true);
        expect(descendantsOf(portraitNotice(page)!).some(element => element.textContent === PORTRAIT_NOTICE_TITLE)).toBe(true);
        page.viewport = LANDSCAPE_PHONE;
        page.view.dispatch("resize", {});
        expect(noticeShown(page)).toBe(false);
    });

    test("playing anyway hides the notice for good, and a layout for any orientation has none", () => {
        const {page, overlay} = installed();
        page.viewport = PORTRAIT_PHONE;
        overlay.applyLayout(layoutOf({orientation: TouchControlsOrientation.Landscape}));
        const dismiss = descendantsOf(portraitNotice(page)!).find(element => element.textContent === PORTRAIT_NOTICE_DISMISS)!;
        const press = dismiss.dispatch("pointerdown", new FakePointerEvent(NOTICE_FINGER, 0, 0));
        expect([press.prevented, noticeShown(page)]).toEqual([true, false]);
        page.view.dispatch("orientationchange", {});
        overlay.applyLayout(layoutOf({orientation: TouchControlsOrientation.Landscape, rightStick: true}));
        expect(noticeShown(page)).toBe(false);
        overlay.applyLayout(layoutOf());
        expect(portraitNotice(page)).toBeUndefined();
    });
});

describe("TouchControlsOverlay Auto after another input", () => {
    test("a key press hides the shown controls, and the next touch on the page shows them again", () => {
        const {page, events, world} = linkedToEngine(COARSE);
        stepWith(world);
        expect(page.overlay).toBeDefined();
        stepWith(world, ...keyPress());
        expect(page.overlay).toBeUndefined();
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect(page.overlay).toBeDefined();
        expect(events).toEqual([CONNECTED, DISCONNECTED, CONNECTED]);
    });

    test("a real pad press hides them too, and a touch brings them back", () => {
        const {page, world} = linkedToEngine(COARSE);
        stepWith(world);
        stepWith(world, ...realPadPress());
        expect(page.overlay).toBeUndefined();
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        stepWith(world);
        expect(page.overlay).toBeDefined();
        stepWith(world, ...realPadPress());
        expect(page.overlay).toBeUndefined();
    });

    test("the touch pad's own stick and buttons, a nudged mouse and a mouse press on the page keep them shown", () => {
        const {page, world, controls} = linkedToEngine(COARSE);
        controls.buttons = [touchButton(GamepadButton.South, "A")];
        stepWith(world);
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        stepWith(world);
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        buttonLabelled(page, "A").dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        stepWith(world);
        page.view.dispatch("pointerdown", {pointerType: MOUSE});
        stepWith(world, {type: "pointerDown", button: PointerButton.Left, x: STICK_LEFT_PX, y: STICK_TOP_PX, pointerKind: PointerKind.Mouse, ...NO_MODIFIERS});
        stepWith(world, {type: "pointerMove", x: STICK_LEFT_PX, y: STICK_TOP_PX, pointerKind: PointerKind.Mouse, ...NO_MODIFIERS});
        expect(page.overlay).toBeDefined();
        stepWith(world, {type: "pointerMove", x: STICK_LEFT_PX + FAR_PX, y: STICK_TOP_PX, pointerKind: PointerKind.Mouse, ...NO_MODIFIERS});
        expect(page.overlay).toBeUndefined();
    });

    test("Always ignores other input, and a fine pointer waits for its first touch as before", () => {
        const always = linkedToEngine(FINE);
        always.controls.visibility = TouchControlsVisibility.Always;
        stepWith(always.world);
        stepWith(always.world, ...keyPress());
        expect(always.page.overlay).toBeDefined();
        const fine = installed(FINE);
        fine.overlay.applyLayout(layoutOf());
        fine.overlay.play({kind: "switchedFromTouch"});
        expect(fine.page.overlay).toBeUndefined();
        fine.page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect(fine.page.overlay).toBeDefined();
    });

    test("a new layout after a switch keeps the controls hidden on a coarse pointer until a touch", () => {
        const {page, overlay} = installed(COARSE);
        overlay.applyLayout(layoutOf());
        overlay.play({kind: "switchedFromTouch"});
        overlay.applyLayout(layoutOf({rightStick: true}));
        expect(page.overlay).toBeUndefined();
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect(page.overlay).toBeDefined();
    });

    test("Beside gives the view its whole area back while hidden, and reserves the columns again on the next touch", () => {
        const {page, world, controls} = linkedToEngine(COARSE, LANDSCAPE_RECT, LANDSCAPE_VIEWPORT);
        controls.placement = TouchControlsPlacement.Beside;
        stepWith(world);
        const narrowed = LANDSCAPE_RECT.width - 2 * LANDSCAPE_COLUMN_PX;
        expect([page.reservations.at(-1), page.container.rect.width]).toEqual([LANDSCAPE_COLUMNS, narrowed]);
        stepWith(world, ...keyPress());
        expect([page.reservations.at(-1), page.container.rect]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT]);
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect([page.reservations.at(-1), page.container.rect.width]).toEqual([LANDSCAPE_COLUMNS, narrowed]);
    });
});

describe("TouchControlsOverlay beside the view", () => {
    function besideOnLandscape(): Installed {
        const result = installed(COARSE);
        result.page.container.rect = LANDSCAPE_RECT;
        result.page.viewport = LANDSCAPE_VIEWPORT;
        result.overlay.applyLayout(layoutOf({placement: TouchControlsPlacement.Beside, buttons: FIRE_AND_PAUSE}));
        return result;
    }

    function rootBox(page: FakePage): (string | undefined)[] {
        const style = page.overlay!.style.properties;
        return [style.get("left"), style.get("top"), style.get("width"), style.get("height")];
    }

    test("on a landscape container a column each side holds the controls: the container shrinks, the overlay covers the whole area", () => {
        const {page} = besideOnLandscape();
        expect(page.reservations).toEqual([{leftPx: LANDSCAPE_COLUMN_PX, rightPx: LANDSCAPE_COLUMN_PX, bottomPx: 0}]);
        expect(page.container.rect).toEqual({left: LANDSCAPE_COLUMN_PX, top: 0, width: LANDSCAPE_RECT.width - 2 * LANDSCAPE_COLUMN_PX, height: LANDSCAPE_RECT.height});
        expect(rootBox(page)).toEqual(["0px", "0px", "800px", "400px"]);
        expect(page.overlay!.classList.tokens.has(TOUCH_CONTROLS_CLASSES.columns)).toBe(true);
    });

    test("the controls are sized in px from the viewport, so the stylesheet and the reserved area agree", () => {
        const {page} = besideOnLandscape();
        const sizes = touchControlSizesOf(LANDSCAPE_VIEWPORT.widthPx, LANDSCAPE_VIEWPORT.heightPx);
        const style = page.overlay!.style.properties;
        expect([
            style.get(TOUCH_CONTROLS_SIZE_PROPERTIES.stick), style.get(TOUCH_CONTROLS_SIZE_PROPERTIES.button),
            style.get(TOUCH_CONTROLS_SIZE_PROPERTIES.gap), style.get(TOUCH_CONTROLS_SIZE_PROPERTIES.column),
        ]).toEqual([`${sizes.stickPx}px`, `${sizes.buttonPx}px`, `${sizes.gapPx}px`, `${LANDSCAPE_COLUMN_PX}px`]);
    });

    test("turning to portrait moves the controls to a band below, and back to columns on turning again", () => {
        const {page} = besideOnLandscape();
        page.container.rect = {left: LANDSCAPE_COLUMN_PX, top: 0, width: PORTRAIT_VIEWPORT.widthPx - 2 * LANDSCAPE_COLUMN_PX, height: PORTRAIT_VIEWPORT.heightPx};
        page.viewport = PORTRAIT_VIEWPORT;
        page.view.dispatch("orientationchange", {});
        expect(page.reservations.at(-1)).toEqual({leftPx: 0, rightPx: 0, bottomPx: PORTRAIT_BAND_PX});
        expect(page.container.rect).toEqual({left: 0, top: 0, width: PORTRAIT_VIEWPORT.widthPx, height: PORTRAIT_VIEWPORT.heightPx - PORTRAIT_BAND_PX});
        expect(rootBox(page)).toEqual(["0px", "0px", "400px", "800px"]);
        expect(page.overlay!.classList.tokens.has(TOUCH_CONTROLS_CLASSES.columns)).toBe(false);
        page.container.rect = {left: 0, top: 0, width: LANDSCAPE_VIEWPORT.widthPx, height: LANDSCAPE_VIEWPORT.heightPx - PORTRAIT_BAND_PX};
        page.viewport = LANDSCAPE_VIEWPORT;
        page.view.dispatch("resize", {});
        expect(page.reservations.at(-1)).toEqual({leftPx: LANDSCAPE_COLUMN_PX, rightPx: LANDSCAPE_COLUMN_PX, bottomPx: 0});
        expect(rootBox(page)).toEqual(["0px", "0px", "800px", "400px"]);
    });

    test("a resize that keeps the area, or a new layout, leaves the container alone", () => {
        const {page, overlay} = besideOnLandscape();
        page.view.dispatch("resize", {});
        overlay.applyLayout(layoutOf({placement: TouchControlsPlacement.Beside, buttons: FIRE_AND_PAUSE, opacity: QUARTER_OPACITY}));
        expect(page.reservations.length).toBe(1);
    });

    test("hiding the controls, or switching to Overlay, gives the container its whole area back", () => {
        const hidden = besideOnLandscape();
        hidden.overlay.applyLayout(layoutOf({placement: TouchControlsPlacement.Beside, visibility: TouchControlsVisibility.Never}));
        expect([hidden.page.reservations.at(-1), hidden.page.container.rect]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT]);
        const removed = besideOnLandscape();
        removed.overlay.removeLayout();
        expect([removed.page.reservations.at(-1), removed.page.container.rect]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT]);
        const overlaid = besideOnLandscape();
        overlaid.overlay.applyLayout(layoutOf({buttons: FIRE_AND_PAUSE}));
        expect([overlaid.page.reservations.at(-1), overlaid.page.container.rect, rootBox(overlaid.page)]).toEqual([NO_RESERVED_AREA, LANDSCAPE_RECT, ["0px", "0px", "800px", "400px"]]);
    });

    test("Overlay never touches the container and sets no px sizes", () => {
        const {page, overlay} = installed(COARSE);
        overlay.applyLayout(layoutOf());
        page.view.dispatch("resize", {});
        expect(page.reservations).toEqual([]);
        expect(page.overlay!.style.properties.has(TOUCH_CONTROLS_SIZE_PROPERTIES.column)).toBe(false);
    });

    test("Auto on a fine pointer keeps the whole area until the first touch shows the controls", () => {
        const {page, overlay} = installed(FINE);
        page.container.rect = LANDSCAPE_RECT;
        page.viewport = LANDSCAPE_VIEWPORT;
        overlay.applyLayout(layoutOf({placement: TouchControlsPlacement.Beside}));
        expect(page.reservations).toEqual([]);
        page.view.dispatch("pointerdown", {pointerType: TOUCH});
        expect(page.reservations.length).toBe(1);
    });
});

describe("TouchControlsOverlay sticks", () => {
    test("a drag sends the offset over the radius, clamped to the circle, captured past the base, and centered on release", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        const down = stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        stick.dispatch("pointermove", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + STICK_RADIUS_PX * HALF, STICK_CENTER_Y));
        stick.dispatch("pointermove", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y - FAR_PX));
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y - FAR_PX));
        expect(padEvents(events)).toEqual([
            axis(GamepadAxis.LeftX, HALF),
            axis(GamepadAxis.LeftX, 0),
            axis(GamepadAxis.LeftY, -1),
            axis(GamepadAxis.LeftY, 0),
        ]);
        expect([down.prevented, down.stopped, stick.captures]).toEqual([true, true, [STICK_FINGER]]);
        expect(stick.children[0].style.properties.get("transform")).toBe("none");
    });

    test("the right stick sends the right axes", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf({leftStick: false, rightStick: true}));
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.rightStick);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y + FAR_PX));
        const sent = padEvents(events) as {readonly axis: GamepadAxis, readonly value: number}[];
        expect(sent.map(event => event.axis)).toEqual([GamepadAxis.RightX, GamepadAxis.RightY]);
        for (const event of sent) expect(event.value).toBeCloseTo(DIAGONAL, EPSILON_DIGITS);
    });

    test("a cancelled or lost pointer centers the stick, once; a second finger on a held stick is ignored", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        stick.dispatch("pointerdown", new FakePointerEvent(THIRD_FINGER, STICK_CENTER_X - FAR_PX, STICK_CENTER_Y));
        stick.dispatch("pointermove", new FakePointerEvent(THIRD_FINGER, STICK_CENTER_X - FAR_PX, STICK_CENTER_Y));
        stick.dispatch("pointercancel", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        stick.dispatch("lostpointercapture", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 0)]);
    });

    test("after the container loses focus the engine has released the pad, so the held stick sends its position again", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        page.container.dispatch("focusout", {relatedTarget: null});
        stick.dispatch("pointermove", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 1)]);
    });
});

describe("TouchControlsOverlay buttons", () => {
    const BUTTONS = [{button: GamepadButton.South, label: "SOUTH"}, {button: GamepadButton.Start, label: "START"}];

    test("a stick finger and a button finger work at once, each released by its own pointer", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf({buttons: BUTTONS}));
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        const south = buttonLabelled(page, "SOUTH");
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        south.dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        expect(south.classList.tokens.has(TOUCH_CONTROLS_CLASSES.pressed)).toBe(true);
        stick.dispatch("pointermove", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y + FAR_PX));
        south.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, 0, 0));
        south.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, 0, 0));
        expect(padEvents(events)).toEqual([
            axis(GamepadAxis.LeftX, 1),
            button(GamepadButton.South, PRESSED),
            axis(GamepadAxis.LeftX, 0),
            axis(GamepadAxis.LeftY, 1),
            button(GamepadButton.South, RELEASED),
            axis(GamepadAxis.LeftY, 0),
        ]);
        expect([south.captures, south.classList.tokens.has(TOUCH_CONTROLS_CLASSES.pressed)]).toEqual([[BUTTON_FINGER], false]);
    });

    test("two fingers on one button press it once and release it with the last; a cancel releases too", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf({buttons: BUTTONS}));
        const start = buttonLabelled(page, "START");
        start.dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        start.dispatch("pointerdown", new FakePointerEvent(THIRD_FINGER, 0, 0));
        start.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        expect(padEvents(events)).toEqual([button(GamepadButton.Start, PRESSED)]);
        start.dispatch("pointercancel", new FakePointerEvent(THIRD_FINGER, 0, 0));
        start.dispatch("lostpointercapture", new FakePointerEvent(THIRD_FINGER, 0, 0));
        expect(padEvents(events)).toEqual([button(GamepadButton.Start, PRESSED), button(GamepadButton.Start, RELEASED)]);
    });

    test("held controls are released when the layout changes or goes away", () => {
        const {page, events, overlay} = installed();
        overlay.applyLayout(layoutOf({buttons: BUTTONS}));
        buttonLabelled(page, "SOUTH").dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick).dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X - FAR_PX, STICK_CENTER_Y));
        overlay.applyLayout(layoutOf());
        expect(padEvents(events).slice(2)).toEqual([axis(GamepadAxis.LeftX, 0), button(GamepadButton.South, RELEASED)]);
        expect(events.filter(event => event.type === "gamepadConnected").length).toBe(1);
    });
});

describe("TouchControlsOverlay focus", () => {
    test("overlay touches keep their default and the page's focus: pointerdown, mousedown and touchstart are cancelled", () => {
        const {page, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const root = page.overlay!;
        const mouse = root.dispatch("mousedown", new FakePointerEvent(STICK_FINGER, 0, 0));
        const touch = root.dispatch("touchstart", new FakePointerEvent(STICK_FINGER, 0, 0));
        expect([mouse.prevented, touch.prevented]).toEqual([true, true]);
        expect(root.registrations.filter(registration => registration.type === "touchstart").map(registration => registration.options?.passive)).toEqual([false]);
    });

    test("if focus left the container during an overlay touch, it goes back to the element that had it, without scrolling", () => {
        const {page, overlay} = installed();
        overlay.applyLayout(layoutOf({buttons: [{button: GamepadButton.South, label: "A"}]}));
        const south = buttonLabelled(page, "A");
        south.dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        page.active = page.outside;
        south.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        expect(page.canvas.calls).toEqual([{preventScroll: true}]);
        expect(page.active).toBe(page.canvas);
    });

    test("focus that stayed in the container is left alone", () => {
        const {page, overlay} = installed();
        overlay.applyLayout(layoutOf());
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        expect(page.canvas.calls.length).toBe(NO_FOCUS_CALLS);
        page.active = page.outside;
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y));
        expect(page.canvas.calls.length).toBe(ONE_FOCUS_CALL);
    });
});

const LEFT_GYRO: TouchControlsGyroLayout = {...NO_GYRO, stick: TouchGyroStick.Left};
const NEUTRAL_BETA = 40;
const NEUTRAL_GAMMA = -5;
const TILT_PAST_FULL_DEGREES = 30;
const HALF_TILT_DEGREES = DEFAULT_GYRO_DEADZONE_DEGREES + (DEFAULT_GYRO_FULL_TILT_DEGREES - DEFAULT_GYRO_DEADZONE_DEGREES) * HALF;
const GRANTED = "granted";
const DENIED = "denied";

class FakeSensor implements TouchOrientationSensor {
    public requests = 0;

    public constructor(private readonly answer: string) {
    }

    public requestPermission(): Promise<string> {
        this.requests++;
        return Promise.resolve(this.answer);
    }
}

function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

function tiltInstalled(sensor: TouchOrientationSensor = {}): Installed {
    const result = installed();
    result.page.sensor = sensor;
    result.overlay.applyLayout(layoutOf({gyro: LEFT_GYRO}));
    return result;
}

function tiltToggle(page: FakePage): FakeElement {
    return elementWith(page, TOUCH_CONTROLS_CLASSES.tilt);
}

function tapTilt(page: FakePage): void {
    const toggle = tiltToggle(page);
    toggle.dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
    toggle.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0));
    toggle.dispatch("touchend", new FakePointerEvent(BUTTON_FINGER, 0, 0));
}

function tiltTo(page: FakePage, betaOffset: number, gammaOffset: number): void {
    page.view.dispatch("deviceorientation", {beta: NEUTRAL_BETA + betaOffset, gamma: NEUTRAL_GAMMA + gammaOffset});
}

function orientationListeners(page: FakePage): number {
    return page.view.registrations.filter(registration => registration.type === "deviceorientation").length;
}

describe("TouchControlsOverlay tilt", () => {
    test("the TILT toggle shows only when a stick is chosen for tilt and the page has orientation events", () => {
        const withoutSensor = installed();
        withoutSensor.overlay.applyLayout(layoutOf({gyro: LEFT_GYRO}));
        expect(descendantsOf(withoutSensor.page.overlay!).some(element => element.className === TOUCH_CONTROLS_CLASSES.tilt)).toBe(false);
        const withoutGyro = installed();
        withoutGyro.page.sensor = {};
        withoutGyro.overlay.applyLayout(layoutOf());
        expect(descendantsOf(withoutGyro.page.overlay!).some(element => element.className === TOUCH_CONTROLS_CLASSES.tilt)).toBe(false);
        const {page} = tiltInstalled();
        expect(tiltToggle(page).textContent).toBe(TILT_LABEL);
    });

    test("tapping turns tilt on without a permission prompt where none exists; the first reading is neutral, later ones drive the stick", () => {
        const {page, events} = tiltInstalled();
        tapTilt(page);
        expect([orientationListeners(page), tiltToggle(page).classList.tokens.has(TOUCH_CONTROLS_CLASSES.tiltOn)]).toEqual([1, true]);
        tiltTo(page, 0, 0);
        expect(padEvents(events)).toEqual([]);
        tiltTo(page, TILT_PAST_FULL_DEGREES, 0);
        tiltTo(page, HALF_TILT_DEGREES, 0);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftY, 1), axis(GamepadAxis.LeftY, HALF)]);
    });

    test("a touch toggles on touchend only, so its pointerup does not toggle a second time; a mouse toggles on pointerup", () => {
        const {page} = tiltInstalled();
        const toggle = tiltToggle(page);
        toggle.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0, TOUCH));
        expect(orientationListeners(page)).toBe(0);
        toggle.dispatch("pointerup", new FakePointerEvent(BUTTON_FINGER, 0, 0, MOUSE));
        expect(orientationListeners(page)).toBe(1);
    });

    test("tapping again turns tilt off, centres the stick and stops listening", () => {
        const {page, events} = tiltInstalled();
        tapTilt(page);
        tiltTo(page, 0, 0);
        tiltTo(page, 0, TILT_PAST_FULL_DEGREES);
        tapTilt(page);
        tiltTo(page, 0, -TILT_PAST_FULL_DEGREES);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 0)]);
        expect([orientationListeners(page), tiltToggle(page).classList.tokens.has(TOUCH_CONTROLS_CLASSES.tiltOn)]).toEqual([0, false]);
    });

    test("a granted permission starts tilt once answered and is not asked again", async () => {
        const sensor = new FakeSensor(GRANTED);
        const {page} = tiltInstalled(sensor);
        tapTilt(page);
        expect([sensor.requests, orientationListeners(page)]).toEqual([1, 0]);
        await settled();
        expect(orientationListeners(page)).toBe(1);
        tapTilt(page);
        tapTilt(page);
        expect([sensor.requests, orientationListeners(page)]).toEqual([1, 1]);
    });

    test("a denied permission marks the toggle unavailable, stays off and is not asked again, also after a rebuild", async () => {
        const sensor = new FakeSensor(DENIED);
        const {page, overlay} = tiltInstalled(sensor);
        tapTilt(page);
        await settled();
        expect([orientationListeners(page), tiltToggle(page).classList.tokens.has(TOUCH_CONTROLS_CLASSES.tiltUnavailable)]).toEqual([0, true]);
        tapTilt(page);
        overlay.applyLayout(layoutOf({gyro: LEFT_GYRO}));
        expect(tiltToggle(page).classList.tokens.has(TOUCH_CONTROLS_CLASSES.tiltUnavailable)).toBe(true);
        tapTilt(page);
        await settled();
        expect([sensor.requests, orientationListeners(page)]).toEqual([1, 0]);
    });

    test("an answer arriving after the controls were removed starts nothing", async () => {
        const sensor = new FakeSensor(GRANTED);
        const {page, overlay} = tiltInstalled(sensor);
        tapTilt(page);
        overlay.removeLayout();
        await settled();
        expect(orientationListeners(page)).toBe(0);
    });

    test("a finger on the tilted stick wins; when it lifts, tilt takes the stick back", () => {
        const {page, events} = tiltInstalled();
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        tapTilt(page);
        tiltTo(page, 0, 0);
        tiltTo(page, 0, TILT_PAST_FULL_DEGREES);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y - FAR_PX));
        tiltTo(page, TILT_PAST_FULL_DEGREES, 0);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 0), axis(GamepadAxis.LeftY, -1)]);
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X, STICK_CENTER_Y - FAR_PX));
        expect(padEvents(events).slice(3)).toEqual([axis(GamepadAxis.LeftY, 1)]);
    });

    test("turning tilt off while a finger holds the stick leaves the finger's value; lifting then centres", () => {
        const {page, events} = tiltInstalled();
        const stick = placedStick(page, TOUCH_CONTROLS_CLASSES.leftStick);
        tapTilt(page);
        tiltTo(page, 0, 0);
        tiltTo(page, 0, TILT_PAST_FULL_DEGREES);
        stick.dispatch("pointerdown", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        tapTilt(page);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1)]);
        stick.dispatch("pointerup", new FakePointerEvent(STICK_FINGER, STICK_CENTER_X + FAR_PX, STICK_CENTER_Y));
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 0)]);
    });

    test("an orientation change recalibrates: the next reading is the new neutral", () => {
        const {page, events} = tiltInstalled();
        tapTilt(page);
        tiltTo(page, 0, 0);
        page.view.dispatch("orientationchange", {});
        tiltTo(page, TILT_PAST_FULL_DEGREES, 0);
        tiltTo(page, TILT_PAST_FULL_DEGREES + HALF_TILT_DEGREES, 0);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftY, HALF)]);
    });

    test("after a focus loss the held tilt is sent again on the next reading", () => {
        const {page, events} = tiltInstalled();
        tapTilt(page);
        tiltTo(page, 0, 0);
        tiltTo(page, 0, TILT_PAST_FULL_DEGREES);
        page.container.dispatch("focusout", {relatedTarget: null});
        tiltTo(page, 0, TILT_PAST_FULL_DEGREES);
        expect(padEvents(events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 1)]);
    });

    test("removing the layout or uninstalling while tilting centres the stick and removes the orientation listener", () => {
        const removed = tiltInstalled();
        tapTilt(removed.page);
        tiltTo(removed.page, 0, 0);
        tiltTo(removed.page, 0, TILT_PAST_FULL_DEGREES);
        removed.overlay.removeLayout();
        expect(orientationListeners(removed.page)).toBe(0);
        expect(padEvents(removed.events)).toEqual([axis(GamepadAxis.LeftX, 1), axis(GamepadAxis.LeftX, 0)]);
        const uninstalled = tiltInstalled();
        tapTilt(uninstalled.page);
        uninstalled.overlay.uninstall();
        expect(uninstalled.page.view.registrations).toEqual([]);
    });

    test("tapping the toggle keeps the game's focus", () => {
        const {page} = tiltInstalled();
        const toggle = tiltToggle(page);
        const down = toggle.dispatch("pointerdown", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        page.active = page.outside;
        const end = toggle.dispatch("touchend", new FakePointerEvent(BUTTON_FINGER, 0, 0));
        expect([down.prevented, end.prevented, page.canvas.calls]).toEqual([true, true, [{preventScroll: true}]]);
    });
});
