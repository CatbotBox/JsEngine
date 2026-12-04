import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiDropdown, UiInteractable, UiOffset, UiSize} from "@jsengine/engine/ui";
import {UI_LINE_FLOATS, UI_LINE_X0, UI_LINE_X1, UI_LINE_Y0, UI_LINE_Y1, UiLines} from "@jsengine/engine/ui/lines";
import {CHEVRON_COLUMNS, CHEVRON_HALF_HEIGHT_CSS_PX, CHEVRON_HALF_WIDTH_CSS_PX, CHEVRON_ROWS, drawChevron} from "./chevron";
import {EditorAppDropdownChevronSystem} from "./dropdownChevrons";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EDITOR_CSS_COLORS, EDITOR_CSS_DISABLED_TEXT} from "./editorCssColors";
import {cssPxAcross, cssPxDown} from "./editorCssLengths";
import {EditorAppDropdownChevron} from "./lookComponents";

const SETTLE_STEPS = 2;
const STROKES = 2;
const FIRST_STROKE = 0, SECOND_STROKE = 1;
const TRAILING_EDGE = 1;
const CENTRED = 0.5;

function chevronWorld(backend: RenderBackendKind): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    createSystems(world, [EditorAppLookSystem, EditorAppDropdownChevronSystem]);
    return world;
}

function settled(world: World): void {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
}

function dropdownIn(world: World): Entity {
    return world.entityManager.createEntity("choice", [Object.assign(new UiDropdown(), {options: ["one", "two"]})]);
}

function chevronOf(world: World, dropdown: Entity): Entity | undefined {
    const entityManager = world.entityManager;
    return entityManager.getComponent<Children>(dropdown, Children)?.children.find(child => entityManager.hasComponent(child, EditorAppDropdownChevron));
}

function strokeAt(lines: UiLines, stroke: number): number[] {
    const base = stroke * UI_LINE_FLOATS, points = lines.points;
    return [points[base + UI_LINE_X0], points[base + UI_LINE_Y0], points[base + UI_LINE_X1], points[base + UI_LINE_Y1]];
}

describe("the window look's drawn chevrons", () => {
    test("a chevron is two strokes meeting below the centre of its one-column cell, as wide and tall as the DOM select's arrow", () => {
        const lines = new UiLines();
        drawChevron(lines, EDITOR_CSS_COLORS.text);
        const halfWidth = cssPxAcross(CHEVRON_HALF_WIDTH_CSS_PX), halfHeight = cssPxDown(CHEVRON_HALF_HEIGHT_CSS_PX);
        const centreX = CHEVRON_COLUMNS * CENTRED, centreY = CHEVRON_ROWS * CENTRED;
        expect(lines.count).toBe(STROKES);
        expect(strokeAt(lines, FIRST_STROKE)).toEqual([centreX - halfWidth, centreY - halfHeight, centreX, centreY + halfHeight]);
        expect(strokeAt(lines, SECOND_STROKE)).toEqual([centreX, centreY + halfHeight, centreX + halfWidth, centreY - halfHeight]);
    });

    test("a dropdown gets a chevron in the select's text colour at the end of its content, dimmed while the dropdown is disabled", () => {
        const world = chevronWorld("pixels"), entityManager = world.entityManager;
        const dropdown = dropdownIn(world);
        settled(world);
        const chevron = chevronOf(world, dropdown)!;
        const lines = entityManager.getComponent<UiLines>(chevron, UiLines)!, offset = entityManager.getComponent<UiOffset>(chevron, UiOffset)!, size = entityManager.getComponent<UiSize>(chevron, UiSize)!;
        expect([lines.count, lines.colors[FIRST_STROKE], offset.anchorX, offset.anchorY, size.width, size.height]).toEqual([STROKES, EDITOR_CSS_COLORS.text, TRAILING_EDGE, CENTRED, CHEVRON_COLUMNS, CHEVRON_ROWS]);
        entityManager.getComponent<UiInteractable>(dropdown, UiInteractable)!.disabled = true;
        settled(world);
        expect([chevronOf(world, dropdown), lines.colors[FIRST_STROKE], lines.colors[SECOND_STROKE]]).toEqual([chevron, EDITOR_CSS_DISABLED_TEXT, EDITOR_CSS_DISABLED_TEXT]);
    });

    test("a dropdown's chevron goes with the dropdown, and the cells look draws none", () => {
        const world = chevronWorld("pixels"), entityManager = world.entityManager;
        const dropdown = dropdownIn(world);
        settled(world);
        const chevron = chevronOf(world, dropdown)!;
        entityManager.destroyEntity(dropdown);
        settled(world);
        expect(entityManager.exists(chevron)).toBe(false);
        const cells = chevronWorld("cells");
        const cellsDropdown = dropdownIn(cells);
        settled(cells);
        expect(chevronOf(cells, cellsDropdown)).toBeUndefined();
    });
});
