import {beforeEach, describe, expect, test} from "../../testing/harness";
import {ALT, centreOf, componentOf, createUiTestWorld, CTRL, CTRL_SHIFT, focusOn, labelled, namedEvents, pointerAt, SHIFT, spawnRoot, stepWith, tapKey} from "../../testing/uiTestRig";
import {FOCUS_GAINED, FOCUS_LOST, keyDown, keyUp, NOT_REPEATED, padAxis, padConnected, padDown, REPEATED, TEST_PAD_ID} from "../../testing/inputEvents";
import type {Entity, EntityManager, World} from "../../core";
import {GAMEPAD_SYSTEMS} from "../../input/gamepadSystems";
import {GamepadAxis, GamepadAxisDirection} from "../../input/gamepadAxis";
import {GamepadButton} from "../../input/gamepadButton";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiShortcut} from "../input/uiShortcut";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {DEFAULT_BIND_PROMPT, DEFAULT_UNKNOWN_PAD_PROMPT, UiBindButton} from "./uiBindButton";
import {UiBindButtonState} from "./uiBindButtonState";
import type {UiCapturedInput} from "./uiCapturedInput";
import {UI_BIND_BUTTON_SYSTEMS} from "./uiBindButtonSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const IDLE_TEXT = "Jump: Space";
const PAD = 0;
const PUSHED = 0.8;
const DRIFTING = 0.2;
const AT_REST = 0;
const UNKNOWN_LAYOUT = false;
const REPORTED_EVENTS = new Set(["change", "cancel", "shortcut", "click"]);

describe("UiBindButtonSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let bind: Entity, other: Entity, field: Entity;

    function after(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return namedEvents(world, REPORTED_EVENTS);
    }

    function clickOn(entity: Entity): InputEvent[] {
        const [x, y] = centreOf(entityManager, entity);
        return [pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y)];
    }

    function shownText(): string {
        return componentOf(entityManager, bind, UiText).text;
    }

    function state(): UiBindButtonState {
        return componentOf(entityManager, bind, UiBindButtonState);
    }

    function listen(settings: Partial<UiBindButton> = {}): void {
        Object.assign(componentOf(entityManager, bind, UiBindButton), settings);
        expect([after(...clickOn(bind)), state().listening, shownText()]).toEqual([["click bind"], true, settings.prompt ?? DEFAULT_BIND_PROMPT]);
    }

    function capturedBy(...events: readonly InputEvent[]): UiCapturedInput | undefined {
        expect(after(...events)).toEqual(["change bind"]);
        expect([state().listening, shownText()]).toEqual([false, IDLE_TEXT]);
        return state().captured;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...GAMEPAD_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_BIND_BUTTON_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        bind = entityManager.createEntity("bind", [new UiBindButton(), labelled(IDLE_TEXT)]);
        other = entityManager.createEntity("other", [new UiBindButton(), labelled("other")]);
        field = entityManager.createEntity("field", [new UiTextField()]);
        const root = spawnRoot(entityManager, [bind, other, field], {direction: "column"});
        entityManager.addComponent(root, Object.assign(new UiShortcut(), {chord: "ctrl+s", name: "save"}));
        world.step();
    });

    test("a click listens, and the next key is the captured one", () => {
        listen({prompt: "Press now"});
        expect(capturedBy(...tapKey(Key.F5))).toEqual({kind: "key", key: Key.F5, ...NO_MODIFIERS});
        expect(after(...tapKey(Key.F6))).toEqual([]);
    });

    test("Enter starts listening, and holding it down does not capture its own repeats", () => {
        focusOn(world, bind);
        after(keyDown(Key.Enter));
        expect([state().listening, after(keyDown(Key.Enter, REPEATED)), after(keyUp(Key.Enter))]).toEqual([true, [], []]);
        expect(capturedBy(...tapKey(Key.Enter))).toEqual({kind: "key", key: Key.Enter, ...NO_MODIFIERS});
    });

    test("a combination is captured whole and neither fires the shortcut of the same keys nor reaches the game", () => {
        listen();
        expect(after(keyDown(Key.Ctrl, NOT_REPEATED, CTRL))).toEqual([]);
        expect(capturedBy(...tapKey(Key.S, CTRL))).toEqual({kind: "key", key: Key.S, ...CTRL});
        expect(world.resources.get(Input).keyboardClaimed).toBe(true);
        expect(after(...tapKey(Key.S, CTRL))).toEqual(["shortcut root"]);
    });

    test("a modifier alone is captured when it is let go", () => {
        listen();
        after(keyDown(Key.Shift, NOT_REPEATED, SHIFT));
        expect(capturedBy(keyUp(Key.Shift))).toEqual({kind: "key", key: Key.Shift, ...NO_MODIFIERS});
    });

    test("a modifier whose release went to another window is not captured by a later release", () => {
        listen();
        after(keyDown(Key.Alt, NOT_REPEATED, ALT), FOCUS_LOST);
        expect([after(FOCUS_GAINED, keyUp(Key.Alt)), state().listening]).toEqual([[], true]);
    });

    test("Tab is captured and the focus stays", () => {
        listen();
        expect(capturedBy(...tapKey(Key.Tab, CTRL_SHIFT))).toEqual({kind: "key", key: Key.Tab, ...CTRL_SHIFT});
        listen();
        expect(capturedBy(...tapKey(Key.Tab))).toEqual({kind: "key", key: Key.Tab, ...NO_MODIFIERS});
        expect(world.resources.get(UiFocus).focused).toBe(bind);
    });

    test("Escape cancels, unless the button takes it as a key too", () => {
        listen();
        expect([after(...tapKey(Key.Escape)), state().listening, state().captured, shownText()]).toEqual([["cancel bind"], false, undefined, IDLE_TEXT]);
        listen({escapeCancels: false});
        expect(capturedBy(...tapKey(Key.Escape))).toEqual({kind: "key", key: Key.Escape, ...NO_MODIFIERS});
    });

    test("a second click and a click elsewhere cancel", () => {
        listen();
        expect([after(...clickOn(bind)), shownText()]).toEqual([["click bind", "cancel bind"], IDLE_TEXT]);
        listen();
        expect([after(...clickOn(field)), shownText(), world.resources.get(UiFocus).focused]).toEqual([["click field", "cancel bind"], IDLE_TEXT, field]);
    });

    test("another bind button takes over", () => {
        listen();
        expect([after(...clickOn(other)), state().listening, componentOf(entityManager, other, UiBindButtonState).listening]).toEqual([["click other", "cancel bind"], false, true]);
        expect(after(...tapKey(Key.A))).toEqual(["change other"]);
    });

    test("a pad button and a pushed stick are captured", () => {
        after(padConnected());
        listen();
        expect(capturedBy(padDown(GamepadButton.LeftBumper))).toEqual({kind: "gamepadButton", button: GamepadButton.LeftBumper});
        listen();
        expect(after(padAxis(GamepadAxis.LeftX, DRIFTING))).toEqual([]);
        expect(capturedBy(padAxis(GamepadAxis.RightY, -PUSHED))).toEqual({kind: "gamepadAxis", axis: GamepadAxis.RightY, direction: GamepadAxisDirection.Negative});
    });

    test("a stick that was already pushed counts only after it was let go", () => {
        after(padConnected(), padAxis(GamepadAxis.LeftX, PUSHED));
        listen();
        expect([after(), after(padAxis(GamepadAxis.LeftX, AT_REST))]).toEqual([[], []]);
        expect(capturedBy(padAxis(GamepadAxis.LeftX, PUSHED))).toEqual({kind: "gamepadAxis", axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Positive});
    });

    test("a pad whose layout is unknown is told so and the button keeps listening", () => {
        after(padConnected(PAD, TEST_PAD_ID, UNKNOWN_LAYOUT));
        listen();
        expect([after(padDown(GamepadButton.South)), state().listening, shownText()]).toEqual([[], true, DEFAULT_UNKNOWN_PAD_PROMPT]);
        expect(capturedBy(...tapKey(Key.A))).toEqual({kind: "key", key: Key.A, ...NO_MODIFIERS});
    });

    test("only the kinds the button takes are captured", () => {
        after(padConnected());
        listen({takesKeys: false});
        expect([after(...tapKey(Key.A)), state().listening]).toEqual([[], true]);
        capturedBy(padDown(GamepadButton.South));
        listen({takesKeys: true, takesGamepad: false});
        after(padDown(GamepadButton.South));
        expect([after(padDown(GamepadButton.East)), state().listening]).toEqual([[], true]);
    });

    test("removing a listening button gives the keyboard back", () => {
        listen();
        entityManager.destroyEntity(bind);
        world.step();
        expect(after(...tapKey(Key.S, CTRL))).toEqual(["shortcut root"]);
    });
});
