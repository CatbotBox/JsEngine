import {describe, expect, test} from "../../engine/testing/harness";
import {playStateText} from "./editorToolbar";

describe("editor toolbar status text", () => {
    test("the play state shows the gameplay tick outside edit mode", () => {
        expect(playStateText({mode: "edit", gameplayTicks: 0})).toBe("Editing");
        expect(playStateText({mode: "play", gameplayTicks: 3})).toBe("Playing (tick 3)");
        expect(playStateText({mode: "paused", gameplayTicks: 4})).toBe("Paused (tick 4)");
    });
});
