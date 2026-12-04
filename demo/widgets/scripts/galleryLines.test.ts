import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, InputMap} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {findDockStack, UI_INPUT_SYSTEMS, UiDock, UiSize} from "@jsengine/engine/ui";
import {UI_LINE_FLOATS, UiLines} from "@jsengine/engine/ui/lines";
import {GalleryDock, GalleryLines} from "./components";
import {galleryDockLayout, LINES_PANEL} from "./galleryDockLayout";
import {drawGalleryLines, GalleryLinesSystem} from "./galleryLines";
import {projectInputActionNames} from "../generated/inputActions";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SETTLE_STEPS = 3;
const LINES_WIDTH = 40;
const LINES_HEIGHT = 14;
const ROWS_STACK = "stack-2";
const TOO_SMALL_UNITS = 2;

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function linesKeys(): InputMap {
    const unbound = Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}]));
    return inputMapOf({...unbound, lines: {keys: [Key.F8]}});
}

describe("the gallery's Lines panel", () => {
    let world: World;
    let dock: Entity;
    let panel: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(linesKeys());
        createSystems(world, [...UI_INPUT_SYSTEMS, GalleryLinesSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        dock = entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: galleryDockLayout()}), new GalleryDock()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LINES_WIDTH, height: LINES_HEIGHT});
        panel = entityManager.createEntity("lines", [new UiLines(), size, new GalleryLines()]);
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    });

    test("F8 opens the Lines panel as a tab beside Rows and closes it again", () => {
        const rowsStack = (): readonly string[] => findDockStack(world.entityManager.getComponent<UiDock>(dock, UiDock)!.layout, ROWS_STACK)?.panels ?? [];
        const shown = [rowsStack().includes(LINES_PANEL)];
        frame(...tap(Key.F8));
        shown.push(rowsStack().includes(LINES_PANEL));
        frame(...tap(Key.F8));
        shown.push(rowsStack().includes(LINES_PANEL));
        expect(shown).toEqual([false, true, false]);
    });

    test("draws a frame, a star, a wave and a zigzag inside its laid-out size, and nothing when too small", () => {
        const lines = world.entityManager.getComponent<UiLines>(panel, UiLines)!;
        expect(lines.count).toBeGreaterThan(0);
        const points = [...lines.points.subarray(0, lines.count * UI_LINE_FLOATS)];
        expect(points.every((value, index) => value >= 0 && value <= (index % 2 === 0 ? LINES_WIDTH : LINES_HEIGHT))).toBe(true);
        drawGalleryLines(lines, TOO_SMALL_UNITS, TOO_SMALL_UNITS);
        expect(lines.count).toBe(0);
    });
});
