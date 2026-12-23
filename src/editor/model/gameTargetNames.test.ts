import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import {gameTargetLabelText, gameTargetName} from "./gameTargetNames";

const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WEB_CELLS: GameTarget = {target: "web", backend: "cells"};
const WINDOW_GPU: GameTarget = {target: "window", backend: "gpu"};

describe("game target names", () => {
    test("the label names the target, and the backend only when the target has more than one", () => {
        expect(gameTargetName(TERMINAL)).toBe("Terminal");
        expect(gameTargetLabelText(TERMINAL)).toBe("Target: Terminal");
        expect(gameTargetLabelText(WEB_CELLS)).toBe("Target: Web (Cells)");
        expect(gameTargetLabelText(WINDOW_GPU)).toBe("Target: Window (WebGPU)");
    });
});
