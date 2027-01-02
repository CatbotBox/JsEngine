import {InputDevice} from "@jsengine/engine/input";
import {describe, expect, test} from "@jsengine/engine/testing";
import type {UseOffer, UseTexts} from "./useWords";
import {useWordsFor} from "./useWords";

const TEXTS: UseTexts = {key: {keys: "[E]", pad: "(A)", touch: ""}, needsTool: "Needs a {tool}", noJob: "Take a tool", noPipes: "No pipes", shapeKey: {keys: "[R]", pad: "(B)", touch: ""}};
const NOTHING: UseOffer = {actionOrNone: undefined, missingToolOrNone: undefined, hasJob: true, shapeOrNone: undefined, lacksPieces: false};

describe("useWordsFor", () => {
    test("names the one action with the button of the device, and leaves it to the touch button on a phone", () => {
        const offer = {...NOTHING, actionOrNone: "Strike"};
        expect([InputDevice.Keyboard, InputDevice.Gamepad, InputDevice.Touch].map(device => useWordsFor(offer, TEXTS, device))).toEqual([
            {button: "Strike", prompt: "[E]  Strike"}, {button: "Strike", prompt: "(A)  Strike"}, {button: "Strike", prompt: ""},
        ]);
    });

    test("names the shape in hand at a gap, and says when there is nothing to lay", () => {
        const atGap = {...NOTHING, actionOrNone: "Place", shapeOrNone: "Bend"};
        expect(useWordsFor(atGap, TEXTS, InputDevice.Keyboard)).toEqual({button: "Place", prompt: "[E]  Place    [R]  Bend"});
        expect(useWordsFor({...atGap, lacksPieces: true}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "No pipes"});
    });

    test("says which tool is missing, and where a job begins", () => {
        expect(useWordsFor({...NOTHING, missingToolOrNone: "pick"}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "Needs a pick"});
        expect(useWordsFor({...NOTHING, hasJob: false}, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: "Take a tool"});
        expect(useWordsFor(NOTHING, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: ""});
    });
});
