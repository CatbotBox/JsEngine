import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Component, Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {FrameRedraw} from "../../engine/rendering/frameRedraw";
import {TextColor} from "../../engine/rendering/textColor";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {UiBox} from "../../engine/ui/node/uiBox";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiScale} from "../../engine/ui/node/uiScale";
import {UiSize} from "../../engine/ui/node/uiSize";
import {UiText} from "../../engine/ui/node/uiText";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_LINES_PASSES} from "./uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const SIZE = {widthPx: 320, heightPx: 192};
const SETTLE_STEPS = 3;
const CLIPPED = true;
const ENABLED = true;
const DISABLED = false;
const PANEL_WIDTH = 16;
const LINES_WIDTH = 18;
const LINES_HEIGHT = 5;
const OVERLAY_WIDTH = 4;
const OVERLAY_HEIGHT = 2;
const OVERLAY_STEP_UNITS = 3;
const OVERLAY_DROP_UNITS = 9;
const ROUNDED = 1;
const SCALED = 1.5;
const ZOOMED = 2;
const NO_DIFFERENCES = 0;
const SLANTED_LINES: readonly (readonly [number, number, number, number])[] = [
    [0.3, 0.7, 17.1, 4.3],
    [0.1, 4.9, 16.7, 0.2],
    [2.35, 0.15, 13.9, 4.85],
    [0, 0, LINES_WIDTH, LINES_HEIGHT],
];

interface Scene {
    readonly greeting: Entity;
    readonly second: Entity;
    readonly panel: Entity;
    readonly overlay: Entity;
    readonly scaledRoot: Entity;
    readonly lines: UiLines;
}

interface Mutation {
    readonly name: string;

    apply(entityManager: EntityManager, scene: Scene): void;
}

function text(value: string, foreground: TextColor): UiText {
    return Object.assign(new UiText(), {text: value, foreground});
}

function fixedSize(width: number, height?: number): UiSize {
    const size = Object.assign(new UiSize(), {widthMode: "fixed", width});
    return height === undefined ? size : Object.assign(size, {heightMode: "fixed", height});
}

function box(background: TextColor): UiBox {
    return Object.assign(new UiBox(), {background, border: "single", borderColor: TextColor.BRIGHT_WHITE, cornerRadius: ROUNDED});
}

function clippedLayout(): UiLayout {
    return Object.assign(new UiLayout(), {align: "start", clip: CLIPPED});
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function child(entityManager: EntityManager, name: string, components: readonly Component[]): Entity {
    return entityManager.createEntity(name, [...components]);
}

function buildScene(entityManager: EntityManager): Scene {
    const root = child(entityManager, "root", [Object.assign(new UiLayout(), {align: "start"})]);
    const panel = child(entityManager, "panel", [clippedLayout(), fixedSize(PANEL_WIDTH), box(TextColor.BLUE)]);
    const greeting = child(entityManager, "greeting", [text("Hello there", TextColor.YELLOW)]);
    const second = child(entityManager, "second", [text("Second line", TextColor.GREEN)]);
    const third = child(entityManager, "third", [text("Third line of text", TextColor.CYAN)]);
    attach(entityManager, panel, [greeting, second, third]);
    const scaledRoot = child(entityManager, "scaled", [Object.assign(new UiScale(), {scale: SCALED}), Object.assign(new UiLayout(), {align: "start"})]);
    const scaledPanel = child(entityManager, "scaled panel", [box(TextColor.MAGENTA), fixedSize(PANEL_WIDTH)]);
    attach(entityManager, scaledPanel, [child(entityManager, "scaled label", [text("Zoomed", TextColor.BRIGHT_WHITE)])]);
    attach(entityManager, scaledRoot, [scaledPanel]);
    const lines = new UiLines();
    const linesPanel = child(entityManager, "lines panel", [clippedLayout(), fixedSize(PANEL_WIDTH, LINES_HEIGHT)]);
    attach(entityManager, linesPanel, [child(entityManager, "lines", [lines, fixedSize(LINES_WIDTH, LINES_HEIGHT)])]);
    for (const [x0, y0, x1, y1] of SLANTED_LINES) lines.line(x0, y0, x1, y1, TextColor.RED);
    lines.line(1, LINES_HEIGHT, LINES_WIDTH - 1, 1, TextColor.GREEN);
    const overlay = child(entityManager, "overlay", [box(TextColor.RED), fixedSize(OVERLAY_WIDTH, OVERLAY_HEIGHT), Object.assign(new UiOffset(), {x: 2, y: 1})]);
    attach(entityManager, root, [panel, scaledRoot, linesPanel, overlay]);
    return {greeting, second, panel, overlay, scaledRoot, lines};
}

const MUTATIONS: readonly Mutation[] = [
    {name: "a label's text", apply: (em, scene) => em.getComponent<UiText>(scene.greeting, UiText)!.text = "Hello where"},
    {name: "an overlapping box moving", apply: (em, scene) => em.getComponent<UiOffset>(scene.overlay, UiOffset)!.x += OVERLAY_STEP_UNITS},
    {name: "a box moving partly over the clipped lines", apply: (em, scene) => em.getComponent<UiOffset>(scene.overlay, UiOffset)!.y += OVERLAY_DROP_UNITS},
    {name: "the box moving off the clipped lines again", apply: (em, scene) => em.getComponent<UiOffset>(scene.overlay, UiOffset)!.y -= OVERLAY_DROP_UNITS},
    {name: "a panel's colour", apply: (em, scene) => em.getComponent<UiBox>(scene.panel, UiBox)!.background = TextColor.CYAN},
    {name: "a new line crossing the clipped lines", apply: (_, scene) => scene.lines.line(0, LINES_HEIGHT * 0.5, LINES_WIDTH, LINES_HEIGHT * 0.25, TextColor.YELLOW)},
    {name: "a label in the middle disappearing", apply: (em, scene) => em.setEnabledState(scene.second, DISABLED)},
    {name: "the label coming back", apply: (em, scene) => em.setEnabledState(scene.second, ENABLED)},
    {name: "a subtree's scale", apply: (em, scene) => em.getComponent<UiScale>(scene.scaledRoot, UiScale)!.scale = ZOOMED},
];

function differingBytes(a: PixelFrame, b: PixelFrame): number {
    let differing = 0;
    for (let index = 0; index < a.rgba.length; index++) if (a.rgba[index] !== b.rgba[index]) differing++;
    return differing;
}

function coversWholeFrame(frame: PixelFrame): boolean {
    const area = frame.changedArea;
    return area === undefined || (area.left === 0 && area.top === 0 && area.right === frame.widthPx && area.bottom === frame.heightPx);
}

const OWN_FRAME = false;
const OVERLAYS_SCENE = true;
const EXPECTED_RESULTS = MUTATIONS.map(mutation => ({name: mutation.name, partial: true, smaller: true, full: true, differingBytes: NO_DIFFERENCES}));

function partialRedrawResults(overlaysScene: boolean): unknown[] {
    const presenter = Object.assign(new MemoryPixelPresenter(SIZE), {overlaysScene});
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    const scene = buildScene(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    const redraw = world.resources.getOrCreate(FrameRedraw);
    return MUTATIONS.map(mutation => {
        mutation.apply(world.entityManager, scene);
        world.step();
        const partial = presenter.lastFrame!;
        redraw.request();
        world.step();
        const full = presenter.lastFrame!;
        return {name: mutation.name, partial: partial.changedArea !== undefined, smaller: !coversWholeFrame(partial), full: full.changedArea === undefined, differingBytes: differingBytes(partial, full)};
    });
}

describe("partial UI redraws on the pixels backend", () => {
    test("each change redraws only its changed area, and the frame is byte for byte the frame a full redraw draws", () => {
        expect(partialRedrawResults(OWN_FRAME)).toEqual(EXPECTED_RESULTS);
    });

    test("over a gpu scene the overlay is redrawn the same way, on a transparent background", () => {
        expect(partialRedrawResults(OVERLAYS_SCENE)).toEqual(EXPECTED_RESULTS);
    });

    test("a frame with nothing changed presents nothing, and a requested redraw draws the whole frame", () => {
        const presenter = new MemoryPixelPresenter(SIZE);
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
        world.entityManager.createEntity("camera", [new Camera()]);
        buildScene(world.entityManager);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const presented = presenter.frames.length;
        world.step();
        const presentedWhenUnchanged = presenter.frames.length - presented;
        world.resources.getOrCreate(FrameRedraw).request();
        world.step();
        expect([presentedWhenUnchanged, presenter.frames.length - presented, presenter.lastFrame!.changedArea]).toEqual([0, 1, undefined]);
    });
});
