import {describe, expect, test} from "../../engine/testing/harness";
import {pauseToggleTarget, playStateText, playToggleLabel, playToggleProblem, playToggleTarget, worldStoppedReason, worldStoppedText} from "./playModeRules";

const STOP_ERROR = "boom";
const STOPPED_REASON = "World stopped: boom. Load a scene to reset it.";

describe("play mode rules shared by both editors", () => {
    test("the play state shows the gameplay tick outside edit mode", () => {
        expect(playStateText({mode: "edit", gameplayTicks: 0})).toBe("Editing");
        expect(playStateText({mode: "play", gameplayTicks: 3})).toBe("Playing (tick 3)");
        expect(playStateText({mode: "paused", gameplayTicks: 4})).toBe("Paused (tick 4)");
    });

    test("Play starts from edit and stops from play or pause; Pause flips between paused and playing", () => {
        expect([playToggleTarget("edit"), playToggleTarget("play"), playToggleTarget("paused")]).toEqual(["play", "edit", "edit"]);
        expect([playToggleLabel("edit"), playToggleLabel("play"), playToggleLabel("paused")]).toEqual(["Play", "Stop", "Stop"]);
        expect([pauseToggleTarget("edit"), pauseToggleTarget("play"), pauseToggleTarget("paused")]).toEqual(["paused", "paused", "play"]);
    });

    test("a stopped world blocks Play from edit mode only, and says how to reset it", () => {
        expect(worldStoppedText(STOP_ERROR)).toBe("World stopped: boom");
        expect(worldStoppedReason(null)).toBeUndefined();
        expect(worldStoppedReason(STOP_ERROR)).toBe(STOPPED_REASON);
        expect(playToggleProblem("edit", STOP_ERROR)).toBe(STOPPED_REASON);
        expect(playToggleProblem("play", STOP_ERROR)).toBeUndefined();
        expect(playToggleProblem("edit", null)).toBeUndefined();
    });
});
