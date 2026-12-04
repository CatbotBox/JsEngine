import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import {gameTargetLabelText, gameTargetName, PREFERRED_GAME_TARGET, projectGameTarget} from "./gameTargetNames";

const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WEB_CELLS: GameTarget = {target: "web", backend: "cells"};
const WEB_GPU: GameTarget = {target: "web", backend: "gpu"};
const WINDOW_GPU: GameTarget = {target: "window", backend: "gpu"};

describe("game target names", () => {
    test("with nothing remembered a project's first target and its configured backend are preferred, keeping WebGPU where the target leaves it open", () => {
        expect(projectGameTarget(undefined)).toEqual(PREFERRED_GAME_TARGET);
        expect(projectGameTarget({web: {}, terminal: {}})).toEqual(WEB_GPU);
        expect(projectGameTarget({web: {backend: "cells"}})).toEqual(WEB_CELLS);
        expect(projectGameTarget({terminal: {}})).toEqual(TERMINAL);
        expect(projectGameTarget({window: {backend: "cells"}})).toEqual(WINDOW_GPU);
    });

    test("the label names the target, and the backend only when the target has more than one", () => {
        expect(gameTargetName(TERMINAL)).toBe("Terminal");
        expect(gameTargetLabelText(TERMINAL)).toBe("Target: Terminal");
        expect(gameTargetLabelText(WEB_CELLS)).toBe("Target: Web (Cells)");
        expect(gameTargetLabelText(WINDOW_GPU)).toBe("Target: Window (WebGPU)");
    });
});
