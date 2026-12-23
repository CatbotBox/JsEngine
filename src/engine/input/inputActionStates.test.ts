import {describe, expect, test} from "../testing/harness";
import {FOCUS_LOST, keyDown, keyUp, NOT_REPEATED, pointerDown, pointerUp, REPEATED, touchDown, touchUp} from "../testing/inputEvents";
import {GamepadButton} from "./gamepadButton";
import {Input} from "./input";
import type {InputAction} from "./input";
import type {InputEvent} from "./inputEvent";
import {inputMapOf} from "./inputMapDefinitions";
import type {InputActionDefinition} from "./inputMapDefinitions";
import {Key} from "./key";
import {PointerButton} from "./pointerButton";

type Claim = "keys" | "pointer" | "both";

interface Frame {
    readonly events?: readonly InputEvent[];
    readonly pad?: number;
    readonly claim?: Claim;
    readonly is: string;
    readonly value?: number;
}

const LEFT_DOWN = pointerDown(PointerButton.Left, 1, 1), LEFT_UP = pointerUp(PointerButton.Left, 1, 1);
const SPACE_OR_LEFT: InputActionDefinition = {keys: [Key.Space], buttons: [PointerButton.Left]};
const CTRL_C: InputActionDefinition = {chords: [{key: Key.C, ctrl: true}]};
const PAD_HOLD_VALUE = 1, PAD_REST_VALUE = 0, PAD_PARTIAL_VALUE = 0.5;

const STORIES: readonly (readonly [string, InputActionDefinition, readonly Frame[]])[] = [
    ["any key presses, holds and releases it, each transition for one frame", {keys: [Key.Space, Key.W]}, [
        {is: "", value: 0},
        {events: [keyDown(Key.W)], is: "pressed held", value: 1},
        {is: "held", value: 1},
        {events: [keyUp(Key.W)], is: "released", value: 0},
        {is: ""},
    ]],
    ["a second key of a held action neither presses it again nor releases it early", {keys: [Key.Space, Key.W]}, [
        {events: [keyDown(Key.Space)], is: "pressed held"},
        {events: [keyDown(Key.W)], is: "held"},
        {events: [keyUp(Key.Space)], is: "held"},
        {events: [keyUp(Key.W)], is: "released"},
    ]],
    ["a tap inside one frame presses and releases it, a key repeat does not press it again", {keys: [Key.F]}, [
        {events: [keyDown(Key.F), keyUp(Key.F)], is: "pressed released"},
        {events: [keyDown(Key.F)], is: "pressed held"},
        {events: [keyDown(Key.F, REPEATED)], is: "held"},
    ]],
    ["losing focus releases keys and buttons", SPACE_OR_LEFT, [
        {events: [keyDown(Key.Space), LEFT_DOWN], is: "pressed held"},
        {events: [FOCUS_LOST], is: "released"},
    ]],
    ["a chord presses on a key-down carrying its modifiers and releases with the key", CTRL_C, [
        {events: [keyDown(Key.C)], is: ""},
        {events: [keyUp(Key.C)], is: ""},
        {events: [keyDown(Key.C, NOT_REPEATED, {ctrl: true, shift: true})], is: "pressed held"},
        {events: [keyUp(Key.C)], is: "released"},
        {events: [keyDown(Key.C, NOT_REPEATED, {ctrl: true}), keyUp(Key.C)], is: "pressed released"},
    ]],
    ["a repeat carrying the modifiers presses the chord of a key already held", CTRL_C, [
        {events: [keyDown(Key.C)], is: ""},
        {events: [keyDown(Key.C, REPEATED, {ctrl: true})], is: "pressed held"},
    ]],
    ["a pointer button drives it", {buttons: [PointerButton.Left]}, [
        {events: [pointerDown(PointerButton.Right, 1, 1)], is: ""},
        {events: [LEFT_DOWN], is: "pressed held", value: 1},
        {events: [LEFT_UP], is: "released"},
    ]],
    ["a touch presses a tap action for its frame alone, a mouse click does not", {keys: [Key.Enter], taps: true}, [
        {events: [LEFT_DOWN], is: ""},
        {events: [LEFT_UP, touchDown(2, 2)], is: "pressed"},
        {is: ""},
        {events: [touchUp(2, 2)], is: ""},
    ]],
    ["while the pointer is claimed it answers from its keys", SPACE_OR_LEFT, [
        {events: [LEFT_DOWN], claim: "pointer", is: "", value: 0},
        {events: [keyDown(Key.Space)], claim: "pointer", is: "pressed held", value: 1},
        {events: [keyUp(Key.Space)], claim: "pointer", is: "released"},
        {is: "held", value: 1},
    ]],
    ["while the keyboard is claimed it answers from its buttons", SPACE_OR_LEFT, [
        {events: [keyDown(Key.Space)], claim: "keys", is: "", value: 0},
        {events: [LEFT_DOWN], claim: "keys", is: "pressed held", value: 1},
        {events: [LEFT_UP], claim: "keys", is: "released"},
        {is: "held", value: 1},
    ]],
    ["each claim lifts on its own next frame", SPACE_OR_LEFT, [
        {events: [keyDown(Key.Space), LEFT_DOWN], claim: "both", is: "", value: 0},
        {claim: "pointer", is: "held"},
    ]],
    ["a pad hold answers under any claim", {...SPACE_OR_LEFT, gamepadButtons: [GamepadButton.South]}, [
        {pad: PAD_HOLD_VALUE, events: [keyDown(Key.Space), LEFT_DOWN], claim: "both", is: "pressed held", value: 1},
        {pad: PAD_HOLD_VALUE, events: [keyUp(Key.Space), LEFT_UP], claim: "both", is: "held"},
        {pad: PAD_REST_VALUE, claim: "both", is: "released", value: 0},
        {pad: PAD_HOLD_VALUE, claim: "pointer", is: "pressed held"},
        {pad: PAD_REST_VALUE, claim: "keys", is: "released"},
    ]],
    ["a key and a pad press it once and release it when the last lets go; the strongest gives its value", {keys: [Key.Space], gamepadButtons: [GamepadButton.South]}, [
        {pad: PAD_PARTIAL_VALUE, is: "", value: PAD_PARTIAL_VALUE},
        {pad: PAD_HOLD_VALUE, events: [keyDown(Key.Space)], is: "pressed held"},
        {pad: PAD_HOLD_VALUE, events: [keyUp(Key.Space)], is: "held"},
        {pad: PAD_PARTIAL_VALUE, events: [keyDown(Key.Space)], is: "held", value: 1},
        {pad: PAD_PARTIAL_VALUE, events: [keyUp(Key.Space)], is: "released", value: PAD_PARTIAL_VALUE},
    ]],
];

function stateOf(input: Input, action: InputAction): string {
    const states = [input.actionPressed(action) && "pressed", input.actionHeld(action) && "held", input.actionReleased(action) && "released"];
    return states.filter(state => state !== false).join(" ");
}

describe("the state of an input action", () => {
    for (const [name, definition, frames] of STORIES) {
        test(name, () => {
            const input = new Input();
            input.useInputMap(inputMapOf({act: definition}));
            const act = input.action("act");
            frames.forEach(({events = [], pad, claim, is, value}, frame) => {
                for (const event of events) input.enqueue(event);
                input.beginFrame();
                if (pad !== undefined) input.applyPadBindingState(act, pad === PAD_HOLD_VALUE, pad);
                if (claim === "keys" || claim === "both") input.claimKeyboard();
                if (claim === "pointer" || claim === "both") input.claimPointer();
                expect([frame, stateOf(input, act)]).toEqual([frame, is]);
                if (value !== undefined) expect([frame, input.actionValue(act)]).toEqual([frame, value]);
            });
        });
    }
});
