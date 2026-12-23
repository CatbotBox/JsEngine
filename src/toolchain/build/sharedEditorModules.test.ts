import {describe, expect, test} from "../../engine/testing/harness";
import {SHARED_EDITOR_MODULE_NAMES} from "../../editor/project/editorExtensions";
import {engineImportError} from "./engineImportCheck";
import {sharedEditorModuleProblem} from "./sharedEditorModules";

const NOT_SHARED = "@jsengine/engine/project";

describe("the engine modules an editor extension takes from the editor", () => {
    test("every shared module is an engine entry point, and an import of any other is refused by name", () => {
        expect(SHARED_EDITOR_MODULE_NAMES.map(name => engineImportError(name) ?? sharedEditorModuleProblem(name)).filter(problem => problem !== undefined)).toEqual([]);
        expect(sharedEditorModuleProblem(NOT_SHARED)).toBe(`editor extensions run inside the editor and cannot import ${NOT_SHARED}; they can import ${SHARED_EDITOR_MODULE_NAMES.join(", ")}`);
    });
});
