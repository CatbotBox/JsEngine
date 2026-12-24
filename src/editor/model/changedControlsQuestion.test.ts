import {describe, expect, test} from "../../engine/testing/harness";
import type {ControlsChange} from "../project/heldControls";
import {CHANGED_FILES_HEADING, changedControlsQuestion, CONTROLS_HAVE_YOUR_RIGHTS, KEEP_CONTROLS_OFF_ANSWER, LOAD_CONTROLS_ANSWER, MAX_LISTED_CHANGES} from "./changedControlsQuestion";

const REVISION = "r1";
const MORE_FILES = 4;
const ANAS: ControlsChange = {who: "Ana", path: "editor/controls.ts"};
const BENS: ControlsChange = {who: "Ben", path: "scripts/colors.ts"};

describe("the question before changed inspector controls are loaded", () => {
    test("names each person once and which files they changed, and says whose rights the controls have", () => {
        const {message, list} = changedControlsQuestion({revision: REVISION, changes: [ANAS, BENS, {...ANAS, path: BENS.path}]});
        expect(message).toBe(`Ana and Ben changed files of this project's own inspector controls. ${CONTROLS_HAVE_YOUR_RIGHTS}`);
        expect(list).toEqual({heading: CHANGED_FILES_HEADING, lines: ["Ana: editor/controls.ts", "Ben: scripts/colors.ts", "Ana: scripts/colors.ts"]});
    });

    test("offers to load them, but starts on No", () => {
        const {choices, dismissText} = changedControlsQuestion({revision: REVISION, changes: [ANAS]});
        expect([choices, dismissText]).toEqual([[{label: LOAD_CONTROLS_ANSWER, value: true}], KEEP_CONTROLS_OFF_ANSWER]);
    });

    test("lists no more than some files and counts the rest", () => {
        const changes = Array.from({length: MAX_LISTED_CHANGES + MORE_FILES}, (_, index) => ({...ANAS, path: `editor/${index}.ts`}));
        const lines = changedControlsQuestion({revision: REVISION, changes}).list?.lines ?? [];
        expect([lines.length, lines.at(-1)]).toEqual([MAX_LISTED_CHANGES + 1, `${MORE_FILES} more`]);
    });
});
