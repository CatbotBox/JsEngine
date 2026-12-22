import {Input, NO_MODIFIERS, PointerButton, PointerKind} from "@jsengine/engine/input";
import {describe, expect, test} from "@jsengine/engine/testing";
import {PointerMoves} from "./menuInput";

const FIRST = {x: 1, y: 1};
const SECOND = {x: 2, y: 1};

function moveTo(input: Input, point: {x: number; y: number}, pointerKind: PointerKind = PointerKind.Mouse): void {
    input.enqueue({type: "pointerMove", ...point, pointerKind, ...NO_MODIFIERS});
}

function follows(moves: PointerMoves, input: Input, enqueue: () => void): boolean {
    enqueue();
    input.beginFrame();
    return moves.follow(input);
}

describe("PointerMoves", () => {
    test("follows a mouse to a new position and ignores one that rests or repeats its position", () => {
        const input = new Input(), moves = new PointerMoves();
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(true);
        expect(follows(moves, input, () => undefined)).toBe(false);
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, SECOND))).toBe(true);
    });

    test("ignores touches and moves with a button down", () => {
        const input = new Input(), moves = new PointerMoves();
        expect(follows(moves, input, () => moveTo(input, FIRST, PointerKind.Touch))).toBe(false);
        expect(follows(moves, input, () => input.enqueue({type: "pointerDown", button: PointerButton.Left, ...FIRST, ...NO_MODIFIERS}))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, SECOND))).toBe(false);
        expect(follows(moves, input, () => input.enqueue({type: "pointerUp", button: PointerButton.Left, ...SECOND, ...NO_MODIFIERS}))).toBe(false);
        expect(follows(moves, input, () => moveTo(input, FIRST))).toBe(true);
    });
});
