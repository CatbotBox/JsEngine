import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity, EntityManager} from "../../engine/core";
import {FrameRedraw} from "../../engine/rendering/frameRedraw";
import {TextColor} from "../../engine/rendering/textColor";
import {UiBox, UiOffset, UiScale, UiText} from "../../engine/ui";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {attachChildren, componentOf, fixedSize, fixedWidth, scaled} from "../../engine/testing/uiTestRig";
import {colouredText, offsetBy, startLayout} from "../../engine/testing/uiWidgetScenes";
import type {PixelFrame} from "./pixelFrame";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_UI_LINES_PASSES} from "./uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const NOTHING_CHANGED = {left: 0, top: 0, right: 0, bottom: 0};
const CLIPPED = true;
const ENABLED = true;
const DISABLED = false;
const PANEL_WIDTH = 16;
const LINES_WIDTH = 18;
const LINES_HEIGHT = 5;
const OVERLAY_DROP_UNITS = 9;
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

type Mutation = readonly [change: string, apply: (entityManager: EntityManager, scene: Scene) => void];

function box(background: TextColor): UiBox {
    return Object.assign(new UiBox(), {background, border: "single", borderColor: TextColor.BRIGHT_WHITE, cornerRadius: 1});
}

function buildScene(em: EntityManager): Scene {
    const greeting = em.createEntity("greeting", [colouredText("Hello there", TextColor.YELLOW)]), second = em.createEntity("second", [colouredText("Second line", TextColor.GREEN)]);
    const panel = em.createEntity("panel", [startLayout(CLIPPED), fixedWidth(PANEL_WIDTH), box(TextColor.BLUE)]);
    attachChildren(em, panel, [greeting, second, em.createEntity("third", [colouredText("Third line of text", TextColor.CYAN)])]);
    const scaledRoot = em.createEntity("scaled", [scaled(1.5), startLayout()]), scaledPanel = em.createEntity("scaled panel", [box(TextColor.MAGENTA), fixedWidth(PANEL_WIDTH)]);
    attachChildren(em, scaledPanel, [em.createEntity("scaled label", [colouredText("Zoomed", TextColor.BRIGHT_WHITE)])]);
    attachChildren(em, scaledRoot, [scaledPanel]);
    const lines = new UiLines(), linesPanel = em.createEntity("lines panel", [startLayout(CLIPPED), fixedSize(PANEL_WIDTH, LINES_HEIGHT)]);
    attachChildren(em, linesPanel, [em.createEntity("lines", [lines, fixedSize(LINES_WIDTH, LINES_HEIGHT)])]);
    for (const [x0, y0, x1, y1] of SLANTED_LINES) lines.line(x0, y0, x1, y1, TextColor.RED);
    lines.line(1, LINES_HEIGHT, LINES_WIDTH - 1, 1, TextColor.GREEN);
    const overlay = em.createEntity("overlay", [box(TextColor.RED), fixedSize(4, 2), offsetBy(2, 1)]);
    attachChildren(em, em.createEntity("root", [startLayout()]), [panel, scaledRoot, linesPanel, overlay]);
    return {greeting, second, panel, overlay, scaledRoot, lines};
}

const MUTATIONS: readonly Mutation[] = [
    ["a label's text", (em, scene) => componentOf(em, scene.greeting, UiText).text = "Hello where"],
    ["an overlapping box moving", (em, scene) => componentOf(em, scene.overlay, UiOffset).x += 3],
    ["a box moving partly over the clipped lines", (em, scene) => componentOf(em, scene.overlay, UiOffset).y += OVERLAY_DROP_UNITS],
    ["the box moving off the clipped lines again", (em, scene) => componentOf(em, scene.overlay, UiOffset).y -= OVERLAY_DROP_UNITS],
    ["a panel's colour", (em, scene) => componentOf(em, scene.panel, UiBox).background = TextColor.CYAN],
    ["a new line crossing the clipped lines", (_, scene) => scene.lines.line(0, LINES_HEIGHT * 0.5, LINES_WIDTH, LINES_HEIGHT * 0.25, TextColor.YELLOW)],
    ["a label in the middle disappearing", (em, scene) => em.setEnabledState(scene.second, DISABLED)],
    ["the label coming back", (em, scene) => em.setEnabledState(scene.second, ENABLED)],
    ["a subtree's scale", (em, scene) => componentOf(em, scene.scaledRoot, UiScale).scale = 2],
];

function coversWholeFrame({changedArea, widthPx, heightPx}: PixelFrame): boolean {
    return changedArea === undefined || (changedArea.left === 0 && changedArea.top === 0 && changedArea.right === widthPx && changedArea.bottom === heightPx);
}

describe("partial UI redraws on the pixels backend", () => {
    test("a still screen is not redrawn and presented only over a gpu scene, with nothing changed; each change redraws only its changed area, and the frame is byte for byte the frame a full redraw draws, on its own background or over a gpu scene", () => {
        for (const overlaysScene of [false, true]) {
            const pixels = new PixelScene({size: {widthPx: 320, heightPx: 192}, passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES], overlaysScene});
            const scene = buildScene(pixels.entityManager), redraw = pixels.world.resources.getOrCreate(FrameRedraw);
            pixels.settle();
            const presented = pixels.presenter.frames.length;
            pixels.settle();
            const areasWhenStill = pixels.presenter.frames.slice(presented).map(({changedArea}) => changedArea);
            expect(areasWhenStill).toEqual(overlaysScene ? [NOTHING_CHANGED, NOTHING_CHANGED, NOTHING_CHANGED] : []);
            for (const [change, apply] of MUTATIONS) {
                apply(pixels.entityManager, scene);
                pixels.world.step();
                const partial = pixels.frame();
                redraw.request();
                pixels.world.step();
                const full = pixels.frame(), differingBytes = partial.rgba.reduce((count, byte, index) => count + (byte === full.rgba[index] ? 0 : 1), 0);
                expect([change, coversWholeFrame(partial), full.changedArea, differingBytes]).toEqual([change, false, undefined, 0]);
            }
        }
    });
});
