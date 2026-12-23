import {Input} from "../../input/input";
import {NO_MODIFIERS, PointerKind} from "../../input/inputEvent";
import {PointerButton} from "../../input/pointerButton";
import {describe, expect, test} from "../../testing/harness";
import {MenuPointer} from "./menuPointer";

const FIRST = {x: 1, y: 1};
const SECOND = {x: 2, y: 1};

function moveTo(input: Input, point: {x: number; y: number}, pointerKind: PointerKind = PointerKind.Mouse): void {
    input.enqueue({type: "pointerMove", ...point, pointerKind, ...NO_MODIFIERS});
}

function follows(moves: MenuPointer, input: Input, enqueue: () => void): boolean {
    enqueue();
    input.beginFrame();
    return moves.movedFreely(input);
}

describe("MenuPointer", () => {
    test("follows a mouse to a new position and ignores one that rests or repeats its position", () => {
        const input = new Input(), moves = new MenuPointer();
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(true);
        expect(follows(moves, input, () => undefined)).toBe(false);
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, SECOND))).toBe(true);
    });

    test("ignores touches and moves with a button down", () => {
        const input = new Input(), moves = new MenuPointer();
        expect(follows(moves, input, () => moveTo(input, FIRST, PointerKind.Touch))).toBe(false);
        expect(follows(moves, input, () => input.enqueue({type: "pointerDown", button: PointerButton.Left, ...FIRST, ...NO_MODIFIERS}))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, SECOND))).toBe(false);
        expect(follows(moves, input, () => input.enqueue({type: "pointerUp", button: PointerButton.Left, ...SECOND, ...NO_MODIFIERS}))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(true);
    });
});
