import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import {askForResource, resourceText, resourceNameProblem, createResource, manifestResourceTypes} from "./resourceCreation";
import type {TextPromptOptions} from "./editorPrompts";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {projectTreeOf} from "./memoryProjectTree";
import type {MemoryProjectTree} from "./memoryProjectTree";
import {undoStackOver} from "./projectFilesTestHarness";

const MANIFEST_TEXT = `{\n  "name": "Fixture",\n  "resources": [\n    {"type": "InputMap", "path": "assets/input.asset.json"}\n  ]\n}\n`;
const RESOURCE_PATH = "assets/tuning.asset.json";
const TAKEN = new Set(["InputMap", "Transform", "prefab"]);

class AnsweringPrompts extends RecordingEditorPrompts {
    public constructor(private readonly answers: (string | undefined)[]) {
        super();
    }

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        this.textAnswer = this.answers.shift();
        return super.askForText(options);
    }
}

function projectFiles(): MemoryProjectTree {
    return projectTreeOf({[PROJECT_MANIFEST_FILE]: MANIFEST_TEXT});
}

describe("New resource", () => {
    test("the name must be a TypeScript identifier that no resource, component or asset type uses yet", () => {
        expect(resourceNameProblem(" Tuning ", TAKEN)).toBeUndefined();
        expect(resourceNameProblem("InputMap", TAKEN)).toBe("InputMap is already the name of a resource, component or asset type");
        expect(resourceNameProblem("my-score", TAKEN)).toBe("A resource name is a TypeScript identifier, such as Score");
        expect(manifestResourceTypes(MANIFEST_TEXT)).toEqual(["InputMap"]);
        expect(manifestResourceTypes("not json")).toEqual([]);
    });

    test("it asks for the name, then for a path validated like any data asset path", async () => {
        const prompts = new AnsweringPrompts([" Tuning ", ` ${RESOURCE_PATH} `]);
        const request = await askForResource(prompts, {existingPaths: new Set(["assets/tuning.asset.json"]), takenTypeNames: TAKEN, folder: "assets"});
        expect(request).toEqual({typeName: "Tuning", path: RESOURCE_PATH});
        const [named, placed] = prompts.askedTexts;
        expect(named.validate?.("InputMap")).toBe("InputMap is already the name of a resource, component or asset type");
        expect(placed.initialValue).toBe("assets/tuning 1.asset.json");
        expect(placed.validate?.(RESOURCE_PATH)).toBe(`${RESOURCE_PATH} already exists`);
        expect(placed.validate?.("assets/tuning.json")).toBe("A data asset file name ends with .asset.json");
        expect(await askForResource(new AnsweringPrompts([undefined]), {existingPaths: new Set(), takenTypeNames: TAKEN, folder: "assets"})).toBeUndefined();
    });

    test("it writes an empty typed asset and binds it in the manifest as one undo step", async () => {
        const files = projectFiles();
        const history = undoStackOver(files);
        history.push(await createResource(files, {typeName: "Tuning", path: RESOURCE_PATH}));
        expect(files.json(RESOURCE_PATH)).toEqual({format: "jsengine-asset", version: 1, type: "Tuning", schema: {}, fields: {}});
        expect(parseDataAssetDocumentWithSchema(resourceText("Tuning")).schema).toEqual({});
        expect(files.json(PROJECT_MANIFEST_FILE)).toEqual({name: "Fixture", resources: [{type: "InputMap", path: "assets/input.asset.json"}, {type: "Tuning", path: RESOURCE_PATH}]});
        expect(history.undoLabel).toBe("Create Tuning Resource");
        await history.undo();
        expect([files.files.has(RESOURCE_PATH), files.text(PROJECT_MANIFEST_FILE)]).toEqual([false, MANIFEST_TEXT]);
        await history.redo();
        expect([files.files.has(RESOURCE_PATH), manifestResourceTypes(files.text(PROJECT_MANIFEST_FILE)!)]).toEqual([true, ["InputMap", "Tuning"]]);
    });

    test("a type the manifest already binds is refused before any file is written", async () => {
        const files = projectFiles();
        let failure = "";
        await createResource(files, {typeName: "InputMap", path: RESOURCE_PATH}).catch((error: unknown) => failure = String(error));
        expect(failure).toBe(`Error: ${PROJECT_MANIFEST_FILE}: "resources[1].type" "InputMap" is already bound by "resources[0]"`);
        expect(files.files.has(RESOURCE_PATH)).toBe(false);
    });
});
