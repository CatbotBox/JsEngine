import {InputDevice} from "@jsengine/engine/input";
import {describe, expect, test} from "@jsengine/engine/testing";
import type {UseOffer, UseTexts} from "./useWords";
import {useWordsFor} from "./useWords";

const TEXTS: UseTexts = {key: {keys: "[E]", pad: "(A)", touch: ""}, needsTool: "Needs a {tool}", noJob: "Take a tool", noPipes: "No pipes", bagFull: "Full", shapeKey: {keys: "[R]", pad: "(B)", touch: ""}};
const NOTHING: UseOffer = {actionOrNone: undefined, aboutOrNone: undefined, missingToolOrNone: undefined, hasJob: true, shapeOrNone: undefined, lacksPieces: false, isBagFull: false};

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

    test("says what would be made, with the keys or without them, and no action while something is missing", () => {
        const plate = {...NOTHING, actionOrNone: "Make", aboutOrNone: "a plate: 5 scrap", shapeOrNone: "Next"};
        expect(useWordsFor(plate, TEXTS, InputDevice.Keyboard)).toEqual({button: "Make", prompt: "[E]  Make    a plate: 5 scrap    [R]  Next"});
        expect(useWordsFor({...plate, actionOrNone: undefined}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "a plate: 5 scrap"});
    });

    test("says which tool is missing, and where a job begins", () => {
        expect(useWordsFor({...NOTHING, missingToolOrNone: "pick"}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "Needs a pick"});
        expect(useWordsFor({...NOTHING, hasJob: false}, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: "Take a tool"});
        expect(useWordsFor({...NOTHING, isBagFull: true}, TEXTS, InputDevice.Touch)).toEqual({button: "", prompt: "Full"});
        expect(useWordsFor(NOTHING, TEXTS, InputDevice.Keyboard)).toEqual({button: "", prompt: ""});
    });
});
