import {describe, expect, test} from "../../engine/testing/harness";
import {CollabRole} from "../project/collabProtocol";
import type {SharingVisitor} from "../project/sharingApi";
import {MAX_LISTED_FILES, stopSharingQuestion, UNSAVED_CHANGES_STAY, UNSAVED_HEADING} from "./stopSharingQuestion";

const MORE_FILES = 3;
const VIC: SharingVisitor = {name: "Vic", role: CollabRole.Editor, unsavedFiles: ["scenes/main.scene.json", "data/tuning.asset.json"]};
const ANN: SharingVisitor = {name: "Ann", role: CollabRole.Editor, unsavedFiles: []};
const GUS: SharingVisitor = {name: "Gus", role: CollabRole.Guest, unsavedFiles: ["scenes/claimed.scene.json"]};

describe("the question before sharing stops", () => {
    test("names who is in, whose changes are not saved, and says that those stay in their own window", () => {
        const question = stopSharingQuestion([VIC, ANN, GUS]);
        expect(question.message).toBe(`Vic, Ann and Gus (guest) are in, and their session ends at once. ${UNSAVED_CHANGES_STAY}`);
        expect(question.list).toEqual({heading: UNSAVED_HEADING, lines: ["Vic: scenes/main.scene.json", "Vic: data/tuning.asset.json"]});
    });

    test("offers Stop Sharing as the first answer only when nobody's changes would be lost", () => {
        expect([[ANN], [ANN, GUS], [ANN, VIC]].map(visitors => stopSharingQuestion(visitors).choices.map(({primary}) => primary))).toEqual([[true], [true], [false]]);
    });

    test("speaks of unsaved changes only when somebody could make some, whatever a guest claims", () => {
        const question = stopSharingQuestion([GUS]);
        expect([question.message, question.list]).toEqual(["Gus (guest) is in, and their session ends at once.", undefined]);
    });

    test("lists no more than some files of one person and counts the rest", () => {
        const unsavedFiles = Array.from({length: MAX_LISTED_FILES + MORE_FILES}, (_, index) => `scenes/${index}.scene.json`);
        const lines = stopSharingQuestion([{...VIC, unsavedFiles}]).list?.lines ?? [];
        expect([lines.length, lines[lines.length - 1]]).toEqual([MAX_LISTED_FILES + 1, `Vic: ${MORE_FILES} more`]);
    });
});
