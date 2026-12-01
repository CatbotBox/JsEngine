import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorEntitySystem} from "../editorProtocol";
import {entitySystemState, entitySystemsTitle, groupPathText} from "./entitySystemsView";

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

    test("counts the systems in the title once they are known", () => {
        expect(entitySystemsTitle(undefined)).toBe("Systems");
        expect(entitySystemsTitle({systems: [RUNNING, RUNNING]})).toBe("Systems (2)");
    });

    test("joins the group path", () => {
        expect(groupPathText(RUNNING)).toBe("TranslationSystemGroup › InnerGroup");
        expect(groupPathText({...RUNNING, groupPath: []})).toBe("");
    });
});
