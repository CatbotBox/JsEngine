import {NO_SAFE_AREA_INSETS} from "../safeAreaInsets";
import type {SafeAreaInsets} from "../safeAreaInsets";
import {FakeDomTarget} from "./fakeDomTarget";
import {TouchDeviceKind} from "../touchControlsDom";
import type {TouchOrientationSensor, TouchOverlayElement, TouchOverlayFocusOptions, TouchOverlayPage, TouchOverlayRect, TouchOverlaySize} from "../touchControlsDom";
import {NO_RESERVED_AREA} from "../touchControlsReservedArea";
import type {ReservedTouchArea} from "../touchControlsReservedArea";
import {TOUCH_CONTROLS_CLASSES} from "../touchControlsStyle";

const STICK_RADIUS_PX = 50;
export const STICK_RECT: TouchOverlayRect = {left: 20, top: 300, width: 2 * STICK_RADIUS_PX, height: 2 * STICK_RADIUS_PX};
export const CONTAINER_RECT: TouchOverlayRect = {left: 0, top: 10, width: 640, height: 400};
export const LANDSCAPE: TouchOverlaySize = {widthPx: 800, heightPx: 400};

export class FakeElement extends FakeDomTarget implements TouchOverlayElement {
    public readonly properties = new Map<string, string>();
    public readonly classes = new Set<string>();
    public readonly style = {setProperty: (name: string, value: string) => void this.properties.set(name, value)};
    public readonly classList = {
        toggle: (token: string, force = !this.classes.has(token)): boolean => {
            if (force) this.classes.add(token);
            else this.classes.delete(token);
            return force;
        },
    };
    public readonly children: FakeElement[] = [];
    public readonly captures: number[] = [];
    public className = "";
    public textContent: string | null = null;
    public removed = false;
    public rect = STICK_RECT;

    public remove(): void {
        this.removed = true;
    }

    public setPointerCapture(pointerId: number): void {
        this.captures.push(pointerId);
    }

    public getBoundingClientRect(): TouchOverlayRect {
        return this.rect;
    }

    public withDescendants(): FakeElement[] {
        return [this, ...this.children.flatMap(child => child.withDescendants())];
    }
}

export class FakeContainer extends FakeDomTarget {
    public rect = CONTAINER_RECT;

    public getBoundingClientRect(): TouchOverlayRect {
        return this.rect;
    }
}

export class FakePage implements TouchOverlayPage<FakeElement> {
    public readonly reservations: ReservedTouchArea[] = [];
    public viewport: TouchOverlaySize = LANDSCAPE;
    public insets: SafeAreaInsets = NO_SAFE_AREA_INSETS;
    public readonly container = new FakeContainer();
    public readonly view = new FakeDomTarget();
    public readonly focuses: (TouchOverlayFocusOptions | undefined)[] = [];
    public readonly canvas = {focus: (options?: TouchOverlayFocusOptions) => void this.focuses.push(options)};
    public readonly mounted: FakeElement[] = [];
    public readonly styleSheets: FakeElement[] = [];
    public active: unknown = this.canvas;
    public sensor: TouchOrientationSensor | undefined = undefined;
    public device = TouchDeviceKind.Unknown;
    public readonly sizeListeners = new Set<() => void>();
    public readonly timers = new Set<{readonly run: () => void; readonly delayMs: number}>();

    public constructor(private readonly coarse: boolean) {
        this.container.descendants.add(this.canvas);
    }

    public readonly createElement = (): FakeElement => new FakeElement();
    public readonly createStyleSheet = (cssText: string): FakeElement => Object.assign(new FakeElement(), {textContent: cssText});
    public readonly append = (parent: FakeElement, child: FakeElement): void => void parent.children.push(child);
    public readonly mountOverlay = (root: FakeElement): void => void this.mounted.push(root);
    public readonly mountStyleSheet = (sheet: FakeElement): void => void this.styleSheets.push(sheet);
    public readonly activeElement = (): unknown => this.active;
    public readonly primaryPointerIsCoarse = (): boolean => this.coarse;
    public readonly orientationSensor = (): TouchOrientationSensor | undefined => this.sensor;
    public readonly screenAngleDegrees = (): number => 0;
    public readonly deviceKind = (): TouchDeviceKind => this.device;
    public readonly startTimer = (run: () => void, delayMs: number): (() => void) => {
        const timer = {run, delayMs};
        this.timers.add(timer);
        return () => void this.timers.delete(timer);
    };

    public pendingDelays(): number[] {
        return [...this.timers].map(({delayMs}) => delayMs);
    }

    public runTimers(): void {
        for (const timer of [...this.timers]) {
            this.timers.delete(timer);
            timer.run();
        }
    }
    public readonly viewportSize = (): TouchOverlaySize => this.viewport;
    public readonly onLaidOutSizeChange = (changed: () => void): (() => void) => {
        this.sizeListeners.add(changed);
        return () => void this.sizeListeners.delete(changed);
    };
    public readonly safeAreaInsets = (): SafeAreaInsets => this.insets;

    public reserveAroundContainer(area: ReservedTouchArea): void {
        this.turnTo(this.viewport, area);
        this.reservations.push(area);
    }

    public turnTo(viewport: TouchOverlaySize, reserved: ReservedTouchArea = this.reservations.at(-1) ?? NO_RESERVED_AREA): void {
        this.viewport = viewport;
        this.container.rect = {left: reserved.leftPx, top: 0, width: viewport.widthPx - reserved.leftPx - reserved.rightPx, height: viewport.heightPx - reserved.bottomPx};
    }

    public shownWithClass(className: string): FakeElement[] {
        return this.mounted.filter(root => !root.removed).flatMap(root => root.withDescendants()).filter(element => element.className.split(" ").includes(className));
    }

    public get overlay(): FakeElement | undefined {
        return this.shownWithClass(TOUCH_CONTROLS_CLASSES.root)[0];
    }

    public get stick(): FakeElement {
        return this.shownWithClass(TOUCH_CONTROLS_CLASSES.stickZone)[0];
    }

    public get ring(): FakeElement {
        return this.shownWithClass(TOUCH_CONTROLS_CLASSES.stick)[0];
    }

    public get tilt(): FakeElement {
        return this.shownWithClass(TOUCH_CONTROLS_CLASSES.tilt)[0];
    }

    public button(label: string): FakeElement {
        return this.shownWithClass(TOUCH_CONTROLS_CLASSES.button).find(element => element.textContent === label)!;
    }
}
