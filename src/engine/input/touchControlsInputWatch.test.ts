import {describe, expect, test} from "../testing/harness";
import {keyDown, padAxis, padConnected, padDown, pointerDown, pointerMove, touchDown} from "../testing/inputEvents";
import {GamepadAxis} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {GamepadSettings} from "./gamepadSettings";
import type {InputEvent} from "./inputEvent";
import {Key} from "./key";
import {PointerButton} from "./pointerButton";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {TouchControlsInputWatch} from "./touchControlsInputWatch";

const SWITCHED = true, STAYED = false;
const DRIFT = 0.15, TILT = 0.6;
const CONTROLS_SHOW = padConnected(TOUCH_CONTROLS_PAD), KEY_PRESS = keyDown(Key.Z), PAD_PRESS = padDown(GamepadButton.South), TOUCH = touchDown(10, 10);

const FRAMES: readonly (readonly [string, readonly (readonly [readonly InputEvent[], boolean])[]])[] = [
    ["keys and pads switch nothing before the controls show", [[[KEY_PRESS, PAD_PRESS], STAYED]]],
    ["a key press switches once", [[[CONTROLS_SHOW], STAYED], [[KEY_PRESS], SWITCHED], [[KEY_PRESS], STAYED]]],
    ["a real pad switches past its deadzones; drift and a bare connect do not",
        [[[CONTROLS_SHOW, padConnected(), padAxis(GamepadAxis.LeftX, DRIFT)], STAYED], [[padAxis(GamepadAxis.LeftX, TILT)], SWITCHED], [[CONTROLS_SHOW, PAD_PRESS], SWITCHED]]],
    ["the touch pad's own stick and buttons never switch",
        [[[CONTROLS_SHOW, padAxis(GamepadAxis.LeftX, TILT, TOUCH_CONTROLS_PAD), padDown(GamepadButton.South, TOUCH_CONTROLS_PAD)], STAYED]]],
    ["a mouse switches only once moved past the threshold; its click alone does not",
        [[[CONTROLS_SHOW, TOUCH, pointerDown(PointerButton.Left, 10, 10), pointerMove(10.4, 10)], STAYED], [[pointerMove(13, 10)], SWITCHED]]],
    ["a touch or the controls showing later in the same frame cancels the switch",
        [[[CONTROLS_SHOW, KEY_PRESS, CONTROLS_SHOW], STAYED], [[KEY_PRESS, TOUCH], STAYED]]],
    ["a touch on the view after a switch arms the watch again",
        [[[CONTROLS_SHOW, KEY_PRESS], SWITCHED], [[TOUCH], STAYED], [[PAD_PRESS], SWITCHED]]],
];

describe("TouchControlsInputWatch", () => {
    for (const [name, frames] of FRAMES) {
        test(name, () => {
            const watch = new TouchControlsInputWatch(), settings = new GamepadSettings();
            expect(frames.map(([events]) => {
                for (const event of events) watch.watch(event, settings);
                return watch.takeSwitchedFromTouch();
            })).toEqual(frames.map(([, switched]) => switched));
        });
    }
});
