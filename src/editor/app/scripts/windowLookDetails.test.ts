import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, System, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiBox, UiButton, UiButtonTheme, UiDropdown, UiLayout, UiModal, UiTabsTheme, UiTextField, UiToggleTheme} from "@jsengine/engine/ui";
import {UiBoxPaint, UiBoxPaintRules, UiBoxPaintSystem} from "@jsengine/engine/ui/boxPaint";
import {UiCheckboxSystem} from "@jsengine/engine/ui/checkbox";
import {UiFontTextSettings} from "@jsengine/engine/ui/font";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {WINDOW_COLORS as colors} from "./windowColors";
import {WINDOW_SHAPES} from "./windowShapes";
import {EditorAppLookOnly, EditorAppLookRole} from "./lookComponents";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";

const SETTLE_STEPS = 3;
const ROUNDED_ELSEWHERE = 0.5;

class RenderedOutlineProbeSystem extends System {
    public static watched: Entity | undefined;
    public static readonly outlinedWhenRendered: boolean[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    onUpdate(): void {
        const watched = RenderedOutlineProbeSystem.watched;
        if (watched !== undefined) RenderedOutlineProbeSystem.outlinedWhenRendered.push(this.entityManager.hasComponent(watched, UiBoxPaint));
    }
}

function lookWorld(backend: RenderBackendKind): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    createSystems(world, [EditorAppLookSystem, EditorAppLookDetailsSystem]);
    return world;
}

function settled(world: World): World {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return world;
}

function has(world: World, entity: Entity, ctor: ComponentCtor<Component>): boolean {
    return world.entityManager.hasComponent(entity, ctor);
}

describe("the window look's details (hairlines, corners, checkboxes, see-through, default text colour)", () => {
    test("dropdowns take the field colours without a focus fill in the window look, and stay plain in cells", () => {
        const world = lookWorld("pixels");
        const dropdown = world.entityManager.createEntity("select", [new UiDropdown()]);
        settled(world);
        const button = world.entityManager.getComponent<UiButton>(dropdown, UiButton)!;
        expect([button.background, button.hoveredBackground, button.focusedBackground, button.borderColor]).toEqual([colors.background, colors.background, colors.background, colors.border]);
        const cells = lookWorld("cells");
        const plain = cells.entityManager.createEntity("select", [new UiDropdown()]);
        settled(cells);
        expect(cells.entityManager.getComponent<UiButton>(plain, UiButton)!.background).toBe(TextColor.DEFAULT);
    });

    test("the window look has its own list, removal and component menu glyphs; cells keeps terminal-safe ones", () => {
        const window = editorAppLookOf(settled(lookWorld("pixels"))).glyphs, cells = editorAppLookOf(settled(lookWorld("cells"))).glyphs;
        expect([window.moveUp, window.moveDown, window.removeItem, window.componentMenu]).toEqual(["↑", "↓", "✕", "⋮"]);
        expect([cells.moveUp, cells.moveDown, cells.componentMenu]).toEqual(["^", "v", "…"]);
    });

    test("pixels installs box paint with the window rules, checkboxes and the text colour; cells installs none of them", () => {
        const window = settled(lookWorld("pixels"));
        expect([window.tryGetSystem(UiBoxPaintSystem) !== undefined, window.tryGetSystem(UiCheckboxSystem) !== undefined]).toEqual([true, true]);
        expect(window.resources.get(UiBoxPaintRules).rules.length).toBeGreaterThan(0);
        expect(window.resources.get(UiFontTextSettings).defaultForeground).toBe(colors.text);
        const cells = settled(lookWorld("cells"));
        expect([cells.tryGetSystem(UiBoxPaintSystem), cells.resources.tryGet(UiBoxPaintRules)]).toEqual([undefined, undefined]);
    });

    test("window themes hand borders to hairlines: unit borders off, rounded corners on, tabs underline instead of a raised title", () => {
        const resources = settled(lookWorld("pixels")).resources;
        const button = resources.get(UiButtonTheme), tabs = resources.get(UiTabsTheme);
        expect([button.border, button.cornerRadius, resources.get(UiToggleTheme).look]).toEqual(["none", WINDOW_SHAPES.buttonRadius, "checkbox"]);
        expect([tabs.activeBackground, tabs.activeUnderlineColor, tabs.stripBorderColor]).toEqual([TextColor.DEFAULT, colors.accent, colors.border]);
    });

    test("bars get an underline, fields rounded corners and side padding, modal dialogs an outline", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        const bar = entityManager.createEntity("bar", [Object.assign(new EditorAppLookRole(), {role: "bar"}), new UiBox()]);
        const field = entityManager.createEntity("field", [Object.assign(new EditorAppLookRole(), {role: "field"}), new UiBox(), new UiTextField()]);
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiButton()]);
        const modal = entityManager.createEntity("modal", [new UiModal(), new Children(dialog)]);
        entityManager.addComponent(dialog, new Parent(modal));
        settled(world);
        expect([has(world, bar, UiBoxPaint), has(world, dialog, UiBoxPaint)]).toEqual([true, true]);
        expect(entityManager.getComponent<UiBoxPaint>(bar, UiBoxPaint)!.hairlineEdges).toBe("bottom");
        const layout = entityManager.getComponent<UiLayout>(field, UiLayout);
        expect([entityManager.getComponent<UiBox>(field, UiBox)!.cornerRadius, layout?.paddingLeft, layout?.paddingRight]).toEqual([WINDOW_SHAPES.fieldRadius, WINDOW_SHAPES.fieldPaddingX, WINDOW_SHAPES.fieldPaddingX]);
    });

    test("a dialog's outline is there in the first frame that renders the dialog", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        createSystems(world, [RenderedOutlineProbeSystem]);
        world.step();
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiButton()]);
        entityManager.createEntity("modal", [new UiModal(), new Children(dialog)]);
        RenderedOutlineProbeSystem.watched = dialog;
        world.step();
        RenderedOutlineProbeSystem.watched = undefined;
        expect(RenderedOutlineProbeSystem.outlinedWhenRendered).toEqual([true]);
    });

    test("every text field box takes the field corners unless it is already rounded", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        const vectorPart = entityManager.createEntity("vectorPart", [new UiTextField(), new UiBox()]);
        const rounded = entityManager.createEntity("rounded", [new UiTextField(), Object.assign(new UiBox(), {cornerRadius: ROUNDED_ELSEWHERE})]);
        world.step();
        expect([entityManager.getComponent<UiBox>(vectorPart, UiBox)!.cornerRadius, entityManager.getComponent<UiBox>(rounded, UiBox)!.cornerRadius])
            .toEqual([WINDOW_SHAPES.fieldRadius, ROUNDED_ELSEWHERE]);
        expect(entityManager.getComponent<UiLayout>(vectorPart, UiLayout)?.paddingLeft).toBe(WINDOW_SHAPES.fieldPaddingX);
    });

    test("look-only entities show in their own look and hide in the other", () => {
        for (const backend of ["pixels", "cells"] as const) {
            const world = lookWorld(backend), entityManager = world.entityManager;
            const windowOnly = entityManager.createEntity("windowOnly", [Object.assign(new EditorAppLookOnly(), {look: "window"})]);
            const cellsOnly = entityManager.createEntity("cellsOnly", [Object.assign(new EditorAppLookOnly(), {look: "cells"})]);
            settled(world);
            expect([entityManager.isEnabled(windowOnly), entityManager.isEnabled(cellsOnly)]).toEqual(backend === "pixels" ? [true, false] : [false, true]);
        }
    });
});
