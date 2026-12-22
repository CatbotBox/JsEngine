import {InputMapAction, Key} from "@jsengine/engine/input";
import {describe, expect, test} from "@jsengine/engine/testing";
import {keyPairsText} from "./controlsText";

function boundTo(name: string, ...keys: Key[]): InputMapAction {
    const action = new InputMapAction();
    action.name = name;
    action.keys = keys;
    return action;
}

describe("keyPairsText", () => {
    test("pairs the keys of two opposite actions in the order they are bound", () => {
        expect(keyPairsText([boundTo("back", Key.S, Key.Down), boundTo("forward", Key.W, Key.Up)], "forward", "back")).toBe("W/S, Up/Down");
    });

    test("lists a key with no counterpart alone", () => {
        expect(keyPairsText([boundTo("left", Key.A, Key.Left), boundTo("right", Key.D)], "left", "right")).toBe("A/D, Left");
    });

    test("names an action the input map does not have", () => {
        expect(() => keyPairsText([boundTo("left", Key.A)], "left", "right")).toThrow("right");
    });
});
