import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, InputMap} from "@jsengine/engine/input";
import {Camera, Color, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {
    KEYBOARD_FOCUS,
    UI_BUTTON_SYSTEMS,
    UI_COLOR_FIELD_SYSTEMS,
    UI_INPUT_SYSTEMS,
    UI_NUMBER_FIELD_SYSTEMS,
    UI_POPUP_SYSTEMS,
    UI_VECTOR_FIELD_SYSTEMS,
    isDockPanelOpen,
    UiColorField,
    UiDock,
    UiFocus,
    UiLayout,
    UiText,
    UiVectorField,
    UiVectorFieldState,
} from "@jsengine/engine/ui";
import {GalleryDock, GalleryInspector, GalleryInspectorField} from "./components";
import {galleryDockLayout, INSPECTOR_PANEL} from "./galleryDockLayout";
import {galleryColorStatus, galleryInspectorStatus, galleryVectorText, GalleryInspectorSystem} from "./galleryInspector";
import {projectInputActionNames} from "../generated/inputActions";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SETTLE_STEPS = 3;
const X_AXIS = 0;
const NOT_YET_CHANGED = "last change: none";
const TINT = Color.hex("#ff8800");

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function inspectorKeys(): InputMap {
    const unbound = Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}]));
    return inputMapOf({...unbound, inspector: {keys: [Key.F4]}});
}

describe("galleryVectorText", () => {
    test("lists each axis to the vector's decimals with its unit", () => {
        expect(galleryVectorText(Object.assign(new UiVectorField(), {x: 0, y: 45.25, z: -1, decimals: 1, unit: "°"}))).toBe("(0.0°, 45.3°, -1.0°)");
        expect(galleryInspectorStatus("Pivot", Object.assign(new UiVectorField(), {axes: 2, x: 0.5, y: 0.25}))).toBe("last change: Pivot (0.50, 0.25)");
    });

    test("a colour field's status shows its #rrggbb", () => {
        expect(galleryColorStatus("Tint", Object.assign(new UiColorField(), {value: TINT}))).toBe("last change: Tint #ff8800");
    });
});

describe("GalleryInspectorSystem", () => {
    let world: World;
    let panel: Entity;
    let status: Entity;
    let position: Entity;
    let tint: Entity;
    let dock: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function statusText(): string {
        return world.entityManager.getComponent<UiText>(status, UiText)!.text;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(inspectorKeys());
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS, GalleryInspectorSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        panel = entityManager.createEntity("inspector", [new UiLayout()]);
        status = entityManager.createEntity("status", [Object.assign(new UiText(), {text: NOT_YET_CHANGED}), new Parent(panel)]);
        position = entityManager.createEntity("position", [new UiVectorField(), Object.assign(new GalleryInspectorField(), {label: "Position"}), new Parent(panel)]);
        tint = entityManager.createEntity("tint", [Object.assign(new UiColorField(), {value: TINT}), Object.assign(new GalleryInspectorField(), {label: "Tint"}), new Parent(panel)]);
        entityManager.addComponent(panel, Object.assign(new GalleryInspector(), {status}));
        dock = entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: galleryDockLayout()}), new GalleryDock()]);
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    });

    test("F4 closes the inspector panel in the gallery dock and opens it again", () => {
        const open = (): boolean => isDockPanelOpen(world.entityManager.getComponent<UiDock>(dock, UiDock)!.layout, INSPECTOR_PANEL);
        const shown = [open()];
        frame(...tap(Key.F4));
        shown.push(open());
        frame(...tap(Key.F4));
        shown.push(open());
        expect(shown).toEqual([true, false, true]);
    });

    test("a change on an inspector vector field shows the field's label and values on the status line", () => {
        const axis = world.entityManager.getComponent<UiVectorFieldState>(position, UiVectorFieldState)!.values[X_AXIS];
        world.resources.getOrCreate(UiFocus).focus(axis, KEYBOARD_FOCUS);
        frame();
        expect(statusText()).toBe(NOT_YET_CHANGED);
        frame(...tap(Key.Up));
        expect(statusText()).toBe("last change: Position (0.10, 0.00, 0.00)");
    });

    test("a change on the inspector's colour field shows its label and #rrggbb on the status line", () => {
        world.resources.getOrCreate(UiFocus).focus(tint, KEYBOARD_FOCUS);
        frame(...tap(Key.Enter));
        frame();
        expect(statusText()).toBe(NOT_YET_CHANGED);
        frame(...tap(Key.Down));
        const value = world.entityManager.getComponent<UiColorField>(tint, UiColorField)!.value;
        expect([value === TINT, statusText()]).toEqual([false, galleryColorStatus("Tint", Object.assign(new UiColorField(), {value}))]);
    });
});
