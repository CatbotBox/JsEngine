import {describe, expect, test} from "../../engine/testing/harness";
import {NO_SMOKE_STEPS, positionedSmokeStepsOf, runPositionedSmokeSteps, SmokeStepError} from "./positionedSmokeSteps";
import type {PositionedSmokeHost} from "./positionedSmokeSteps";
import type {SmokeInputEvent} from "./smokeInput";

const CLICK_EVENTS = 3;

class RecordingHost implements PositionedSmokeHost {
    public readonly done: string[] = [];

    public sendInput(event: SmokeInputEvent): void {
        this.done.push("x" in event ? `${event.type}@${event.x},${event.y}` : `${event.type}:${event.keyCode}`);
    }

    public async sleep(ms: number): Promise<void> {
        this.done.push(`sleep:${ms}`);
    }

    public async capture(path: string): Promise<void> {
        this.done.push(`shot:${path}`);
    }
}

describe("positioned smoke steps", () => {
    test("parse clicks, double clicks, keys, typed text, waits and shots, skipping empty steps", () => {
        expect(positionedSmokeStepsOf(undefined)).toBe(NO_SMOKE_STEPS);
        expect(positionedSmokeStepsOf("click:10,20; double: 3 ,4;key:ctrl+a;type:a b;wait:500;shot:C:\\shots\\one.png;")).toEqual([
            {kind: "click", x: 10, y: 20},
            {kind: "doubleClick", x: 3, y: 4},
            {kind: "key", chord: "ctrl+a"},
            {kind: "type", text: "a b"},
            {kind: "wait", ms: 500},
            {kind: "shot", path: "C:\\shots\\one.png"},
        ]);
    });

    test("a step without a kind, a bad point, a bad wait or an empty shot is refused", () => {
        for (const bad of ["click", "click:1", "click:a,b", "wait:soon", "shot: ", "move:1,2", "key:"]) {
            expect(() => positionedSmokeStepsOf(bad)).toThrow(SmokeStepError);
        }
    });

    test("running the steps sends clicks, keys and typed characters, waits and captures in order, settling after input", async () => {
        const host = new RecordingHost();
        await runPositionedSmokeSteps(positionedSmokeStepsOf("click:1,2;double:3,4;key:Escape;type:hi;wait:9;shot:a.png"), host);
        const settle = host.done[CLICK_EVENTS];
        expect(host.done).toEqual([
            "mouseMove@1,2", "mouseDown@1,2", "mouseUp@1,2", settle,
            "mouseMove@3,4", "mouseDown@3,4", "mouseUp@3,4", "mouseMove@3,4", "mouseDown@3,4", "mouseUp@3,4", settle,
            "keyDown:Escape", "keyUp:Escape", settle,
            "keyDown:h", "char:h", "keyUp:h", "keyDown:i", "char:i", "keyUp:i", settle,
            "sleep:9",
            "shot:a.png",
        ]);
        expect(settle.startsWith("sleep:")).toBe(true);
    });
});
