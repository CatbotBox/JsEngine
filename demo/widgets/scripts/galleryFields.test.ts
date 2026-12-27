import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, InputMap} from "@jsengine/engine/input";
import {Camera, Color, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {
    KEYBOARD_FOCUS,
    pickerItem,
    UI_BUTTON_SYSTEMS,
    UI_INPUT_SYSTEMS,
    UI_LIST_SYSTEMS,
    UI_NUMBER_FIELD_SYSTEMS,
    UI_PICKER_SYSTEMS,
    UI_POPUP_SYSTEMS,
    UI_SCROLL_LAYOUT_SYSTEMS,
    UI_VECTOR_FIELD_SYSTEMS,
    UiButton,
    UiFocus,
    UiLayout,
    UiNumberField,
    UiPicker,
    UiText,
    UiVectorField,
    UiVectorFieldState,
    vectorAxisBit,
} from "@jsengine/engine/ui";
import {GalleryFields, GallerySample, GallerySampleField} from "./galleryFieldsComponents";
import {GalleryFieldsSystem, NO_PICK} from "./galleryFields";
import {gallerySampleText, resetSample} from "./gallerySamples";
import {projectInputActionNames} from "../generated/inputActions";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const X_AXIS = 0;
const Z_AXIS = 2;
const SETTLE_STEPS = 3;
const TINT_A = Color.hex("#ff8800");
const TINT_B = Color.hex("#3377ff");

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function unboundKeys(): InputMap {
    return inputMapOf(Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}])));
}

describe("gallerySampleText", () => {
    test("names the sample and lists every value, the layer by name and the tint as #rrggbb", () => {
        const sample = Object.assign(new GallerySample(), {label: "A", speed: 2, y: 1, layer: 1, tint: TINT_A});
        expect(gallerySampleText(sample)).toBe("A: enabled, speed 2.0, (0.00, 1.00, 0.00), visible, UI, #ff8800");
        resetSample(sample);
        expect(gallerySampleText(sample)).toBe("A: enabled, speed 0.0, (0.00, 0.00, 0.00), visible, Default, #ffffff");
    });
});

describe("GalleryFieldsSystem", () => {
    let world: World;
    let samples: Entity[];
    let speed: Entity;
    let position: Entity;
    let picker: Entity;
    let status: Entity;
    let picked: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function sample(index: number): GallerySample {
        return world.entityManager.getComponent<GallerySample>(samples[index], GallerySample)!;
    }

    function text(entity: Entity): string {
        return world.entityManager.getComponent<UiText>(entity, UiText)!.text;
    }

    function focus(entity: Entity): void {
        world.resources.getOrCreate(UiFocus).focus(entity, KEYBOARD_FOCUS);
        frame();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(unboundKeys());
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS,
            ...UI_POPUP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, GalleryFieldsSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const panel = entityManager.createEntity("fields", [new UiLayout()]);
        const field = (name: string, key: string, widget: Component) => entityManager.createEntity(name, [widget, Object.assign(new GallerySampleField(), {key}), new Parent(panel)]);
        speed = field("speed", "speed", Object.assign(new UiNumberField(), {max: 100, step: 0.5, decimals: 1}));
        position = field("position", "position", new UiVectorField());
        status = entityManager.createEntity("status", [new UiText(), new Parent(panel)]);
        picked = entityManager.createEntity("picked", [new UiText(), new Parent(panel)]);
        picker = entityManager.createEntity("picker", [Object.assign(new UiPicker(), {items: [pickerItem("Sprite", "Rendering"), pickerItem("Camera", "Rendering")]}),
            new UiButton(), Object.assign(new UiText(), {text: "Add"}), new Parent(panel)]);
        entityManager.addComponent(panel, Object.assign(new GalleryFields(), {status, picked}));
        samples = [
            entityManager.createEntity("a", [Object.assign(new GallerySample(), {label: "A", speed: 2, x: 4, z: 0, tint: TINT_A})]),
            entityManager.createEntity("b", [Object.assign(new GallerySample(), {label: "B", speed: 5, x: 7, z: 3, tint: TINT_B})]),
        ];
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    });

    test("the fields show the first sample, mark what the samples disagree on as mixed, and the status lists both samples", () => {
        const number = world.entityManager.getComponent<UiNumberField>(speed, UiNumberField)!;
        const vector = world.entityManager.getComponent<UiVectorField>(position, UiVectorField)!;
        expect([number.value, number.mixed, vector.x, vector.mixedAxes]).toEqual([2, true, 4, vectorAxisBit(X_AXIS) | vectorAxisBit(Z_AXIS)]);
        expect(text(status)).toBe(`${gallerySampleText(sample(0))}\n${gallerySampleText(sample(1))}`);
        expect(text(picked)).toBe(NO_PICK);
    });

    test("an arrow step changes every sample's own value by the step, and they stay mixed", () => {
        focus(speed);
        frame(...tap(Key.Up));
        frame(...tap(Key.Up));
        expect([sample(0).speed, sample(1).speed, world.entityManager.getComponent<UiNumberField>(speed, UiNumberField)!.mixed]).toEqual([3, 6, true]);
    });

    test("a typed value is written to every sample", () => {
        focus(speed);
        frame({type: "text", text: "2.5"}, ...tap(Key.Enter));
        expect([sample(0).speed, sample(1).speed, world.entityManager.getComponent<UiNumberField>(speed, UiNumberField)!.mixed]).toEqual([2.5, 2.5, false]);
        expect(text(status)).toBe(`${gallerySampleText(sample(0))}\n${gallerySampleText(sample(1))}`);
        expect(text(status).startsWith("A: enabled, speed 2.5")).toBe(true);
    });

    test("an edit on one vector axis changes only that axis and keeps each sample's other axes", () => {
        const z = world.entityManager.getComponent<UiVectorFieldState>(position, UiVectorFieldState)!.values[Z_AXIS];
        focus(z);
        frame(...tap(Key.Up));
        expect([[sample(0).x, sample(0).z], [sample(1).x, sample(1).z]]).toEqual([[4, 0.1], [7, 3.1]]);
        frame({type: "text", text: "2"}, ...tap(Key.Enter));
        expect([[sample(0).x, sample(0).z], [sample(1).x, sample(1).z]]).toEqual([[4, 2], [7, 2]]);
        expect(world.entityManager.getComponent<UiVectorField>(position, UiVectorField)!.mixedAxes).toBe(vectorAxisBit(X_AXIS));
    });

    test("an item chosen in the picker shows on the picked line", () => {
        focus(picker);
        frame(...tap(Key.Enter));
        frame();
        frame();
        frame(...tap(Key.Down));
        frame(...tap(Key.Enter));
        frame();
        expect(text(picked)).toBe("picked: Camera");
    });
});
