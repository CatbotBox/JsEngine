import {InputDevice} from "@jsengine/engine/input";
import {InteractionSpot} from "@jsengine/engine/interaction";
import {describe, expect, test} from "@jsengine/engine/testing";
import type {UseOffer, UseTexts} from "./useWords";
import {useWordsFor} from "./useWords";

const TEXTS: UseTexts = {key: {keys: "[E]", pad: "(A)", touch: ""}, needsTool: "Needs a {tool}", noJob: "Take a tool"};
const HEAP = Object.assign(new InteractionSpot(), {action: "Strike"});
const NOTHING: UseOffer = {spotOrNone: undefined, missingToolOrNone: undefined, hasJob: true};

describe("useWordsFor", () => {
    test("names the one action with the button of the device, and leaves it to the touch button on a phone", () => {
        const offer = {...NOTHING, spotOrNone: HEAP};
        expect([InputDevice.Keyboard, InputDevice.Gamepad, InputDevice.Touch].map(device => useWordsFor(offer, TEXTS, device))).toEqual([
            {button: "Strike", prompt: "[E]  Strike"}, {button: "Strike", prompt: "(A)  Strike"}, {button: "Strike", prompt: ""},
        ]);
    });

    test("says which tool is missing, and where a job begins", () => {
        expect(useWordsFor({...NOTHING, missingToolOrNone: "pick"}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "Needs a pick"});
        expect(useWordsFor({...NOTHING, hasJob: false}, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: "Take a tool"});
        expect(useWordsFor(NOTHING, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: ""});
    });
});
