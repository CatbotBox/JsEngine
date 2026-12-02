import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorEntitySystem} from "../editorProtocol";
import {entitySystemState, groupPathText} from "./entitySystemRow";
import {entitySystemsHeading} from "./entitySystemsView";

const RUNNING: EditorEntitySystem = {
    name: "MoveSystem",
    groupPath: ["TranslationSystemGroup", "InnerGroup"],
    enabled: true,
    running: true,
    suspendedWhileEditing: false,
    accessRecorded: true,
    components: [],
};

describe("entity systems view", () => {
    test("names the state a system is in, disabled first", () => {
        expect(entitySystemState(RUNNING)).toBe("running");
        expect(entitySystemState({...RUNNING, running: false})).toBe("idle");
        expect(entitySystemState({...RUNNING, running: false, suspendedWhileEditing: true})).toBe("paused while editing");
        expect(entitySystemState({...RUNNING, enabled: false, suspendedWhileEditing: true})).toBe("disabled");
    });

    test("the heading counts the matching systems and names the entity", () => {
        expect(entitySystemsHeading(1, "Player")).toBe("1 system matches Player");
        expect(entitySystemsHeading(2, "Player")).toBe("2 systems match Player");
    });

    test("joins the group path", () => {
        expect(groupPathText(RUNNING)).toBe("TranslationSystemGroup › InnerGroup");
        expect(groupPathText({...RUNNING, groupPath: []})).toBe("");
    });
});
