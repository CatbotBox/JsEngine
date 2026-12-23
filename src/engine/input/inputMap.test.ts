import {describe, expect, test} from "../testing/harness";
import {keyDown, keyUp, NOT_REPEATED, pointerDown, pointerUp, REPEATED} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {Input} from "./input";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD, GamepadAxisBinding, InputMap} from "./inputMap";
import {inputMapOf} from "./inputMapDefinitions";
import {resolveInputActions} from "./inputActionResolution";
import type {GamepadAxisBindingDefinition} from "./inputMapDefinitions";
import {inputMapFieldsBindGamepad} from "./inputMapFieldsBindGamepad";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {Key} from "./key";
import {PointerButton} from "./pointerButton";
import {NO_MODIFIERS} from "./inputEvent";
import type {InputEvent, Modifiers} from "./inputEvent";

const CUSTOM_THRESHOLD = 0.25;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const POINTER_X = 3;
const POINTER_Y = 4;
const QUIT_ACTIONS = {quit: "quit"} as const;
const MOVE_ACTIONS = {up: "moveUp", down: "moveDown"} as const;

function frame(input: Input, ...events: InputEvent[]): readonly InputEvent[] {
    for (const event of events) input.enqueue(event);
    input.beginFrame();
    return input.events;
}

function worldWithMap(map?: InputMap): World {
    const world = new World({platform: new MemoryPlatform()});
    if (map !== undefined) world.resources.insert(map);
    return world;
}

describe("inputMapOf", () => {
    test("copies pad buttons and axis bindings, filling a left-out direction and threshold with the defaults", () => {
        const buttons = [GamepadButton.South, GamepadButton.RightTrigger];
        const axes: GamepadAxisBindingDefinition[] = [{axis: GamepadAxis.LeftY}, {axis: GamepadAxis.RightX, direction: GamepadAxisDirection.Negative, threshold: CUSTOM_THRESHOLD}];
        const [jump] = inputMapOf({jump: {gamepadButtons: buttons, gamepadAxes: axes}}).actions;
        expect(jump.gamepadButtons).toEqual(buttons);
        expect(jump.gamepadButtons).not.toBe(buttons);
        expect(jump.gamepadAxes.every(binding => binding instanceof GamepadAxisBinding)).toBe(true);
        expect(jump.gamepadAxes.map(binding => [binding.axis, binding.direction, binding.threshold])).toEqual([
            [GamepadAxis.LeftY, GamepadAxisDirection.Positive, DEFAULT_GAMEPAD_AXIS_THRESHOLD],
            [GamepadAxis.RightX, GamepadAxisDirection.Negative, CUSTOM_THRESHOLD],
        ]);
    });

    test("an action without pad bindings gets empty pad lists", () => {
        const [quit] = inputMapOf({quit: {keys: [Key.Escape]}}).actions;
        expect([quit.gamepadButtons, quit.gamepadAxes]).toEqual([[], []]);
    });
});

describe("inputMapFieldsBindGamepad", () => {
    test("is true when some action has a pad button or a pad axis binding", () => {
        expect(inputMapFieldsBindGamepad({actions: [{name: "quit", keys: ["Escape"]}, {name: "jump", gamepadButtons: ["South"]}]})).toBe(true);
        expect(inputMapFieldsBindGamepad({actions: [{name: "steer", gamepadButtons: [], gamepadAxes: [{axis: "LeftX"}]}]})).toBe(true);
    });

    test("is false for key-only maps, empty pad lists and any other shape, without throwing", () => {
        const notBinding: readonly unknown[] = [
            {actions: [{name: "quit", keys: ["Escape"], chords: [], buttons: ["Left"], gamepadButtons: [], gamepadAxes: []}]},
            {actions: []},
            {actions: "South"},
            {actions: [null, 7, "jump", [["South"]], {gamepadButtons: "South"}, {gamepadAxes: {axis: "LeftX"}}]},
            {},
            null,
            undefined,
            "InputMap",
            [{gamepadButtons: ["South"]}],
        ];
        expect(notBinding.map(fields => inputMapFieldsBindGamepad(fields))).toEqual(notBinding.map(() => false));
    });
});

describe("resolveInputActions", () => {
    test("a world without an InputMap throws, naming the actions and the manifest entry that loads one", () => {
        expect(() => resolveInputActions(worldWithMap(), QUIT_ACTIONS))
            .toThrow("This world has no InputMap resource to resolve the input actions \"quit\" from: list {\"type\": \"InputMap\", \"path\": \"assets/input.asset.json\"}");
    });

    test("an action the map lacks throws, listing what it has", () => {
        const world = worldWithMap(inputMapOf({moveUp: {keys: [Key.W]}}));
        expect(() => resolveInputActions(world, MOVE_ACTIONS)).toThrow("The InputMap has no action named \"moveDown\"; add it to the input map (it has \"moveUp\")");
    });

    test("a map naming one action twice throws", () => {
        const map = inputMapOf({quit: {keys: [Key.Escape]}});
        map.actions.push(map.actions[0]);
        expect(() => resolveInputActions(worldWithMap(map), QUIT_ACTIONS)).toThrow("The InputMap lists the action \"quit\" more than once");
    });

    test("names resolve to the same handles every time and bind the world's Input to the map", () => {
        const world = worldWithMap(inputMapOf({moveUp: {keys: [Key.W]}, moveDown: {keys: [Key.S]}}));
        const first = resolveInputActions(world, MOVE_ACTIONS);
        const again = resolveInputActions(world, {down: "moveDown"});
        expect(again.down).toBe(first.down);
        const input = world.resources.get(Input);
        expect([input.actionName(first.up), input.actionName(first.down)]).toEqual(["moveUp", "moveDown"]);
        frame(input, keyDown(Key.S));
        expect([input.actionHeld(first.up), input.actionHeld(first.down)]).toEqual([false, true]);
    });

    test("a handle from another Input throws instead of reading another action", () => {
        const resolved = resolveInputActions(worldWithMap(inputMapOf({moveUp: {keys: [Key.W]}, moveDown: {keys: [Key.S]}})), MOVE_ACTIONS);
        const other = new Input();
        other.useInputMap(inputMapOf({moveUp: {keys: [Key.W]}}));
        other.action("moveUp");
        expect(() => other.actionHeld(resolved.down)).toThrow("Unknown input action");
    });
});

describe("Input.isActionEvent", () => {
    test("matches key-downs including repeats, key-ups, chords with their modifiers and pointer buttons", () => {
        const input = new Input();
        input.useInputMap(inputMapOf({
            up: {keys: [Key.Up]},
            quit: {chords: [{key: Key.C, ctrl: true}]},
            look: {buttons: [PointerButton.Left]},
        }));
        const up = input.action("up"), quit = input.action("quit"), look = input.action("look");
        expect(input.isActionEvent(keyDown(Key.Up), up)).toBe(true);
        expect(input.isActionEvent(keyDown(Key.Up, REPEATED, CTRL), up)).toBe(true);
        expect(input.isActionEvent(keyUp(Key.Up), up)).toBe(true);
        expect(input.isActionEvent(keyDown(Key.Down), up)).toBe(false);
        expect(input.isActionEvent(keyDown(Key.C), quit)).toBe(false);
        expect(input.isActionEvent(keyDown(Key.C, NOT_REPEATED, CTRL), quit)).toBe(true);
        expect(input.isActionEvent(keyUp(Key.C), quit)).toBe(true);
        expect(input.isActionEvent(pointerDown(PointerButton.Left, POINTER_X, POINTER_Y), look)).toBe(true);
        expect(input.isActionEvent(pointerUp(PointerButton.Left, POINTER_X, POINTER_Y), look)).toBe(true);
        expect(input.isActionEvent(pointerDown(PointerButton.Right, POINTER_X, POINTER_Y), look)).toBe(false);
        expect(input.isActionEvent({type: "pointerMove", x: POINTER_X, y: POINTER_Y, ...NO_MODIFIERS}, look)).toBe(false);
    });
});

describe("InputSystem and a changing InputMap", () => {
    test("replacing the map's actions, as a data asset reload does, rebinds by name before the frame's events", () => {
        const map = inputMapOf({moveUp: {keys: [Key.W]}, moveDown: {keys: [Key.S]}});
        const world = worldWithMap(map);
        const {up} = resolveInputActions(world, MOVE_ACTIONS);
        const input = world.resources.get(Input);
        map.actions = inputMapOf({moveDown: {keys: [Key.S]}, moveUp: {keys: [Key.Up]}}).actions;
        input.enqueue(keyDown(Key.Up));
        world.step();
        expect(input.actionPressed(up)).toBe(true);
    });

    test("a map that drops an action the game resolved stops the frame with the action's name", () => {
        const map = inputMapOf({moveUp: {keys: [Key.W]}, moveDown: {keys: [Key.S]}});
        const world = worldWithMap(map);
        resolveInputActions(world, MOVE_ACTIONS);
        map.actions = inputMapOf({moveUp: {keys: [Key.W]}}).actions;
        expect(() => world.step()).toThrow("The InputMap has no action named \"moveDown\"");
    });

    test("a world without an InputMap keeps raw keys working and resolves nothing", () => {
        const world = worldWithMap();
        const input = world.resources.getOrCreate(Input);
        input.enqueue(keyDown(Key.W));
        world.step();
        expect(input.keyPressed(Key.W)).toBe(true);
    });
});
