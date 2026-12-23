import {describe, expect, test} from "../../engine/testing/harness";
import {keyEventsOfChord} from "./smokeInput";

describe("keyEventsOfChord", () => {
    test("a shortcut presses its modifiers with the key and types nothing", () => {
        expect(keyEventsOfChord("Ctrl+Shift+P")).toEqual([
            {type: "keyDown", keyCode: "p", modifiers: ["control", "shift"]},
            {type: "keyUp", keyCode: "p", modifiers: ["control", "shift"]},
        ]);
    });

    test("a letter is sent lower case, since Electron reads an upper-case key code as Shift held", () => {
        expect(keyEventsOfChord("Ctrl+Z").map(event => event.keyCode)).toEqual(["z", "z"]);
    });

    test("named keys pass through, and DOM arrow names become Electron's", () => {
        expect(keyEventsOfChord("Escape").map(event => [event.type, event.keyCode])).toEqual([["keyDown", "Escape"], ["keyUp", "Escape"]]);
        expect(keyEventsOfChord("ArrowUp")[0].keyCode).toBe("Up");
        expect(keyEventsOfChord("Shift+ArrowLeft")[0]).toEqual({type: "keyDown", keyCode: "Left", modifiers: ["shift"]});
    });

    test("an unknown modifier or a missing key is refused", () => {
        expect(() => keyEventsOfChord("Hyper+K")).toThrow("\"Hyper\" in \"Hyper+K\" is not a modifier");
        expect(() => keyEventsOfChord("Ctrl+")).toThrow("names no key");
    });
});

