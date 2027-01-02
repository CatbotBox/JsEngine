import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import {GpuCanvasDisplay} from "./gpuCanvasDisplay";
import {NO_SAFE_AREA_INSETS} from "./safeAreaInsets";
import type {SafeAreaInsets} from "./safeAreaInsets";
import {offscreenCanvas} from "./offscreenCanvasTestFixtures";
import {FakeAnimationFrames} from "./testing/fakeAnimationFrames";
import {FakeDomTarget} from "./testing/fakeDomTarget";
import {FakeResizeObservers} from "./testing/fakeResizeObserver";
import {FakeWorldWorker, PAGE_NAME} from "./testing/fakeWorldWorker";
import type {TouchOverlayRect, TouchOverlaySize} from "./touchControlsDom";
import {connectWorldWorker} from "./worldWorkerPage";
import type {SurfaceSize} from "./worldWorkerProtocol";

const LANDSCAPE: TouchOverlaySize = {widthPx: 800, heightPx: 400};
const PORTRAIT: TouchOverlaySize = {widthPx: 400, heightPx: 800};
const NOTCH_LEFT: SafeAreaInsets = {leftPx: 60, topPx: 0, rightPx: 40, bottomPx: 20};
const NOTCH_RIGHT: SafeAreaInsets = {...NOTCH_LEFT, leftPx: NOTCH_LEFT.rightPx, rightPx: NOTCH_LEFT.leftPx};
const NOTCH_TOP: SafeAreaInsets = {leftPx: 0, topPx: 60, rightPx: 0, bottomPx: 40};
const CONTROLS_PX = 140;
const LEFT_CONTROLS_PX = CONTROLS_PX + NOTCH_LEFT.leftPx;
const RIGHT_CONTROLS_PX = CONTROLS_PX + NOTCH_LEFT.rightPx;
const NO_MARGIN_PX = 0;
const DEVICE_PIXEL_RATIO = 2;
const NOW_MS = 0;
const STARTED_NARROW: TouchOverlaySize = {...LANDSCAPE, widthPx: 700};
const NOT_SHOWN: TouchOverlaySize = {widthPx: 0, heightPx: 0};
const ONE_PIXEL = 1;
const WHOLE_LANDSCAPE = {left: 0, top: 0, width: LANDSCAPE.widthPx, height: LANDSCAPE.heightPx};

class FakeElement extends FakeDomTarget {
    public readonly style: Record<string, string> = {};
    public readonly classList = {toggle: (): boolean => false};
    public hidden = false;
    public removed = false;
    public reallocations = 0;
    private widthPx = 0;

    public constructor(public readonly ownerDocument: unknown, private readonly place: () => TouchOverlayRect) {
        super();
    }

    public get width(): number {
        return this.widthPx;
    }

    public set width(widthPx: number) {
        this.widthPx = widthPx;
        this.reallocations++;
    }

    public getBoundingClientRect(): TouchOverlayRect {
        const {left, top} = this.place();
        return {left, top, width: Number.parseFloat(this.style.width), height: Number.parseFloat(this.style.height)};
    }

    public remove(): void {
        this.removed = true;
    }

    public focus(): void {
    }

    public append(): void {
    }

    public transferControlToOffscreen(): OffscreenCanvas {
        return offscreenCanvas();
    }
}

class FakePhone {
    public viewport = LANDSCAPE;
    public insets = NO_SAFE_AREA_INSETS;
    public readonly frames = new FakeAnimationFrames();
    public readonly sizes = new FakeResizeObservers();
    public readonly orientation = new FakeDomTarget();
    public readonly appended: FakeElement[] = [];
    public readonly window = Object.assign(new FakeDomTarget(), {
        devicePixelRatio: DEVICE_PIXEL_RATIO,
        screen: {orientation: this.orientation},
        parent: undefined as unknown,
        ResizeObserver: this.sizes.constructorOfPage,
        matchMedia: () => new FakeDomTarget(),
        requestAnimationFrame: (callback: () => void) => this.frames.requestAnimationFrame(callback),
        getComputedStyle: () => ({
            paddingLeft: `${this.insets.leftPx}px`, paddingTop: `${this.insets.topPx}px`, paddingRight: `${this.insets.rightPx}px`, paddingBottom: `${this.insets.bottomPx}px`,
        }),
    });
    public readonly document = {
        defaultView: this.window,
        activeElement: undefined,
        documentElement: this.layoutViewport(),
        body: {append: (element: FakeElement) => void this.appended.push(element), classList: {toggle: () => false}},
        createElement: () => new FakeElement(this.document, () => this.containerRect()),
    };
    public readonly container = Object.assign(new FakeDomTarget(), {getBoundingClientRect: () => this.containerRect(), append: () => undefined});
    private readonly margins = {leftPx: NO_MARGIN_PX, rightPx: NO_MARGIN_PX};

    public constructor() {
        this.window.parent = this.window;
    }

    public reserveBesideContainer(leftPx: number, rightPx: number): void {
        Object.assign(this.margins, {leftPx, rightPx});
        this.container.dispatch("resize");
    }

    private layoutViewport(): {readonly clientWidth: number; readonly clientHeight: number} {
        return Object.defineProperties({clientWidth: 0, clientHeight: 0}, {clientWidth: {get: () => this.viewport.widthPx}, clientHeight: {get: () => this.viewport.heightPx}});
    }

    private containerRect(): TouchOverlayRect {
        const {leftPx, rightPx} = this.margins;
        return {left: leftPx, top: 0, width: this.viewport.widthPx - leftPx - rightPx, height: this.viewport.heightPx};
    }
}

function shares({leftPx, topPx, rightPx, bottomPx}: SafeAreaInsets, {widthPx, heightPx}: TouchOverlaySize): CoveredScreenEdges {
    return {left: leftPx / widthPx, top: topPx / heightPx, right: rightPx / widthPx, bottom: bottomPx / heightPx};
}

function surfaceOf({widthPx, heightPx}: TouchOverlaySize, safeArea?: CoveredScreenEdges): SurfaceSize {
    return {kind: "pixels", widthPx, heightPx, ...(safeArea === undefined ? {} : {safeArea})};
}

describe("a page's display on a phone with covered edges", () => {
    const pageDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    let phone: FakePhone;
    let worker: FakeWorldWorker;

    function mounted(insets: SafeAreaInsets): GpuCanvasDisplay {
        phone.insets = insets;
        return new GpuCanvasDisplay(phone.container as unknown as HTMLElement);
    }

    function opened(insets: SafeAreaInsets): GpuCanvasDisplay {
        const display = mounted(insets);
        worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: PAGE_NAME});
        return display;
    }

    function resizes(): SurfaceSize[] {
        return worker.postedOf("resize").map(message => message.surface);
    }

    beforeEach(() => {
        phone = new FakePhone();
        Object.defineProperty(globalThis, "document", {value: phone.document, configurable: true, writable: true});
    });

    afterEach(() => {
        if (pageDocument === undefined) Reflect.deleteProperty(globalThis, "document");
        else Object.defineProperty(globalThis, "document", pageDocument);
    });

    test("the world starts with the covered shares of the canvas, and without any on a page where nothing is covered", () => {
        opened(NOTCH_LEFT);
        expect(worker.postedOf("init").map(message => message.surface)).toEqual([surfaceOf(LANDSCAPE, shares(NOTCH_LEFT, LANDSCAPE))]);
        opened(NO_SAFE_AREA_INSETS);
        const [{surface}] = worker.postedOf("init");
        expect([surface, "safeArea" in surface]).toEqual([surfaceOf(LANDSCAPE), false]);
    });

    test("turning the phone to its other side tells the world the new covered edges once", () => {
        for (const turned of [() => phone.window.dispatch("orientationchange"), () => phone.orientation.dispatch("change")]) {
            const display = opened(NOTCH_LEFT);
            phone.insets = NOTCH_RIGHT;
            turned();
            phone.frames.refresh(NOW_MS);
            expect(resizes()).toEqual([surfaceOf(LANDSCAPE, shares(NOTCH_RIGHT, LANDSCAPE))]);
            display.dispose();
        }
    });

    test("new covered edges at the same size do not make the canvas anew", () => {
        const display = mounted(NOTCH_LEFT), canvas = display.canvas as unknown as FakeElement;
        let changes = 0;
        display.onResize(() => changes++);
        const reallocations = canvas.reallocations;
        phone.insets = NOTCH_RIGHT;
        phone.window.dispatch("orientationchange");
        expect([changes, canvas.reallocations - reallocations]).toEqual([1, 0]);
        phone.viewport = PORTRAIT;
        phone.window.dispatch("resize");
        expect([changes, canvas.reallocations - reallocations]).toEqual([2, 1]);
    });

    test("covered edges that a browser reports only in the frame after the turn reach the world too", () => {
        opened(NOTCH_LEFT);
        phone.window.dispatch("orientationchange");
        phone.insets = NOTCH_RIGHT;
        expect(resizes()).toEqual([]);
        phone.frames.refresh(NOW_MS);
        expect(resizes()).toEqual([surfaceOf(LANDSCAPE, shares(NOTCH_RIGHT, LANDSCAPE))]);
    });

    test("turning the phone upright and back sends each size with its own covered edges", () => {
        opened(NOTCH_LEFT);
        const turnTo = (viewport: TouchOverlaySize, insets: SafeAreaInsets): void => {
            Object.assign(phone, {viewport, insets});
            phone.window.dispatch("resize");
            phone.window.dispatch("orientationchange");
            phone.frames.refresh(NOW_MS);
        };
        turnTo(PORTRAIT, NOTCH_TOP);
        turnTo(LANDSCAPE, NOTCH_LEFT);
        expect(resizes()).toEqual([surfaceOf(PORTRAIT, shares(NOTCH_TOP, PORTRAIT)), surfaceOf(LANDSCAPE, shares(NOTCH_LEFT, LANDSCAPE))]);
    });

    test("touch controls beside the canvas take over the covered sides, and give them back when they hide", () => {
        opened(NOTCH_LEFT);
        phone.reserveBesideContainer(LEFT_CONTROLS_PX, RIGHT_CONTROLS_PX);
        phone.reserveBesideContainer(NO_MARGIN_PX, NO_MARGIN_PX);
        const between = {...LANDSCAPE, widthPx: LANDSCAPE.widthPx - LEFT_CONTROLS_PX - RIGHT_CONTROLS_PX};
        expect(resizes()).toEqual([
            surfaceOf(between, {left: 0, top: 0, right: 0, bottom: NOTCH_LEFT.bottomPx / LANDSCAPE.heightPx}),
            surfaceOf(LANDSCAPE, shares(NOTCH_LEFT, LANDSCAPE)),
        ]);
    });

    test("a resize event that changes neither the size nor the covered edges sends nothing", () => {
        opened(NOTCH_LEFT);
        phone.container.dispatch("resize");
        phone.window.dispatch("orientationchange");
        phone.frames.refresh(NOW_MS);
        expect(resizes()).toEqual([]);
    });

    test("a page that grows without a resize event is filled, sent once and measured for touches", () => {
        phone.viewport = STARTED_NARROW;
        const display = opened(NOTCH_LEFT);
        display.showScreenUnit(ONE_PIXEL, ONE_PIXEL);
        phone.viewport = LANDSCAPE;
        phone.sizes.elementsLaidOut();
        phone.sizes.elementsLaidOut();
        expect(resizes()).toEqual([surfaceOf(LANDSCAPE, shares(NOTCH_LEFT, LANDSCAPE))]);
        expect(display.cellArea()).toEqual({...WHOLE_LANDSCAPE, columns: LANDSCAPE.widthPx, rows: LANDSCAPE.heightPx});
    });

    test("covered edges that change alone, without any event, reach the world", () => {
        opened(NO_SAFE_AREA_INSETS);
        phone.insets = NOTCH_LEFT;
        phone.sizes.elementsLaidOut();
        expect(resizes()).toEqual([surfaceOf(LANDSCAPE, shares(NOTCH_LEFT, LANDSCAPE))]);
    });

    test("the container and the covered edges are watched, and a container that is not shown keeps its last size", () => {
        const display = opened(NOTCH_LEFT);
        expect(phone.sizes.observed).toEqual([phone.container, phone.appended[0]]);
        phone.viewport = NOT_SHOWN;
        phone.sizes.elementsLaidOut();
        expect(resizes()).toEqual([]);
        display.dispose();
        expect(phone.sizes.observers.size).toBe(0);
    });

    test("a display that is gone has no probe in the page and listens to no turn", () => {
        const display = opened(NOTCH_LEFT);
        phone.window.dispatch("orientationchange");
        display.dispose();
        phone.insets = NOTCH_RIGHT;
        phone.frames.refresh(NOW_MS);
        expect([phone.appended.map(({removed}) => removed), phone.window.listenersOf("orientationchange").length, phone.orientation.listenersOf("change").length, resizes()]).toEqual([[true], 0, 0, []]);
    });
});
