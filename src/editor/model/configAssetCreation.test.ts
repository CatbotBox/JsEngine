import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import {askForConfigAsset, configAssetText, configTypeNameProblem, createConfigAsset, manifestResourceTypes} from "./configAssetCreation";
import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "./editorPrompts";
import {MemoryProjectFiles, undoStackOver} from "./projectFilesTestHarness";
import type {SchemaKeyAnswer, SchemaKeyOptions} from "./schemaKeyPrompt";

const MANIFEST_TEXT = `{\n  "name": "Fixture",\n  "resources": [\n    {"type": "InputMap", "path": "assets/input.asset.json"}\n  ]\n}\n`;
const CONFIG_PATH = "assets/tuning.asset.json";
const TAKEN = new Set(["InputMap", "Transform", "prefab"]);

class AnsweringPrompts implements EditorPrompts {
    public readonly asked: TextPromptOptions[] = [];

    public constructor(private readonly answers: (string | undefined)[]) {
    }

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        this.asked.push(options);
        return Promise.resolve(this.answers.shift());
    }

    public askForSavePath(_options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        return Promise.resolve(undefined);
    }

    public askForChoice<T>(_options: ChoiceOptions<T>): Promise<T | undefined> {
        return Promise.resolve(undefined);
    }

    public askForSchemaKey(_options: SchemaKeyOptions): Promise<SchemaKeyAnswer | undefined> {
        return Promise.resolve(undefined);
    }
}

function projectFiles(): MemoryProjectFiles {
    const files = new MemoryProjectFiles();
    files.files.set(PROJECT_MANIFEST_FILE, new TextEncoder().encode(MANIFEST_TEXT));
    return files;
}

describe("New Config Asset", () => {
    test("the type name must be a TypeScript identifier that no resource, component or asset type uses yet", () => {
        expect(configTypeNameProblem(" Tuning ", TAKEN)).toBeUndefined();
        expect(configTypeNameProblem("InputMap", TAKEN)).toBe("InputMap is already the name of a resource, component or asset type");
        expect(configTypeNameProblem("my-config", TAKEN)).toBe("A type name is a TypeScript identifier, such as GameConfig");
        expect(manifestResourceTypes(MANIFEST_TEXT)).toEqual(["InputMap"]);
        expect(manifestResourceTypes("not json")).toEqual([]);
    });

    test("it asks for the type name, then for a path validated like any data asset path", async () => {
        const prompts = new AnsweringPrompts([" Tuning ", ` ${CONFIG_PATH} `]);
        const request = await askForConfigAsset(prompts, {existingPaths: new Set(["assets/tuning.asset.json"]), takenTypeNames: TAKEN, folder: "assets"});
        expect(request).toEqual({typeName: "Tuning", path: CONFIG_PATH});
        const [named, placed] = prompts.asked;
        expect(named.validate?.("InputMap")).toBe("InputMap is already the name of a resource, component or asset type");
        expect(placed.initialValue).toBe("assets/tuning 1.asset.json");
        expect(placed.validate?.(CONFIG_PATH)).toBe(`${CONFIG_PATH} already exists`);
        expect(placed.validate?.("assets/tuning.json")).toBe("A data asset file name ends with .asset.json");
        expect(await askForConfigAsset(new AnsweringPrompts([undefined]), {existingPaths: new Set(), takenTypeNames: TAKEN, folder: "assets"})).toBeUndefined();
    });

    test("it writes an empty typed asset and binds it in the manifest as one undo step", async () => {
        const files = projectFiles();
        const history = undoStackOver(files);
        history.push(await createConfigAsset(files, {typeName: "Tuning", path: CONFIG_PATH}));
        expect(files.json(CONFIG_PATH)).toEqual({format: "jsengine-asset", version: 1, type: "Tuning", schema: {}, fields: {}});
        expect(parseDataAssetDocumentWithSchema(configAssetText("Tuning")).schema).toEqual({});
        expect(files.json(PROJECT_MANIFEST_FILE)).toEqual({name: "Fixture", resources: [{type: "InputMap", path: "assets/input.asset.json"}, {type: "Tuning", path: CONFIG_PATH}]});
        expect(history.undoLabel).toBe("Create Tuning Config Asset");
        await history.undo();
        expect([files.files.has(CONFIG_PATH), files.text(PROJECT_MANIFEST_FILE)]).toEqual([false, MANIFEST_TEXT]);
        await history.redo();
        expect([files.files.has(CONFIG_PATH), manifestResourceTypes(files.text(PROJECT_MANIFEST_FILE)!)]).toEqual([true, ["InputMap", "Tuning"]]);
    });

    test("a type the manifest already binds is refused before any file is written", async () => {
        const files = projectFiles();
        let failure = "";
        await createConfigAsset(files, {typeName: "InputMap", path: CONFIG_PATH}).catch((error: unknown) => failure = String(error));
        expect(failure).toBe(`Error: ${PROJECT_MANIFEST_FILE}: "resources[1].type" "InputMap" is already bound by "resources[0]"`);
        expect(files.files.has(CONFIG_PATH)).toBe(false);
    });
});
