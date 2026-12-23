import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorResourceDescription} from "../editorProtocol";
import {dataAssetText, fieldsToSave, isDraftDirty, openDataAssetDraft, withDraftField} from "./dataAssetDrafts";
import {projectTreeOf} from "./memoryProjectTree";
import type {MemoryProjectTree} from "./memoryProjectTree";
import {undoStackOver} from "./projectFilesTestHarness";
import {applySchemaEditToFile, draftWithSchemaEdit} from "./schemaDocuments";
import {addSchemaKey, removeSchemaKey, retypeSchemaKey} from "./schemaEdits";
import {editableFieldsOf} from "./schemaFieldMatches";
import {schemaRowsOf, typesEntriesOf} from "./schemaRows";
import {SCHEMA_ROOT} from "./schemaStructs";
import {removeTypesEntry} from "./schemaTypesEdits";

const PATH = "assets/config.asset.json";
const NO_ENGINE_ENUMS = (): undefined => undefined;
const HEADER = {type: "GameConfig", types: {Curve: {base: "number"}}, schema: {speed: "number", curve: "Curve", hud: {title: "string"}}};
const FIELDS = {speed: 2, curve: {base: 1}, hud: {title: "Hi"}};
const STALE_DESCRIPTION: EditorResourceDescription = {typeName: "GameConfig", fields: [
    {key: "speed", kind: "integer"},
    {key: "curve", kind: "struct", typeName: "Curve", fields: [{key: "base", kind: "number"}]},
    {key: "hud", kind: "struct", fields: [{key: "title", kind: "string", nullable: false}]},
    {key: "gone", kind: "boolean"},
]};

function projectFiles(): MemoryProjectTree {
    return projectTreeOf({[PATH]: dataAssetText(HEADER, FIELDS)});
}

describe("schema edits on the asset file", () => {
    test("an edit rewrites schema and fields together as one undoable file edit", async () => {
        const files = projectFiles();
        const history = undoStackOver(files);
        const before = files.text(PATH);
        const applied = await applySchemaEditToFile(files, PATH, "Add schema.lives", addSchemaKey(SCHEMA_ROOT, "lives", "integer", NO_ENGINE_ENUMS));
        history.push(applied.command);
        expect(files.json(PATH)).toEqual({format: "jsengine-asset", version: 1, ...HEADER, schema: {...HEADER.schema, lives: "integer"}, fields: {...FIELDS, lives: 0}});
        await history.undo();
        expect(files.text(PATH)).toBe(before);
        await history.redo();
        expect(applied.saved.fields.lives).toBe(0);
    });

    test("a reset is reported with the key path, and removing the last types entry drops the types block", async () => {
        const files = projectFiles();
        const retyped = await applySchemaEditToFile(files, PATH, "Retype", retypeSchemaKey(SCHEMA_ROOT, "curve", "boolean", NO_ENGINE_ENUMS));
        expect([retyped.resetKeys, retyped.saved.fields.curve]).toEqual([["schema.curve"], false]);
        await applySchemaEditToFile(files, PATH, "Remove Curve", removeTypesEntry("Curve"));
        expect(Object.keys(files.json(PATH) as object)).toEqual(["format", "version", "type", "schema", "fields"]);
    });

    test("an open draft takes the edit but keeps its unsaved value edits", async () => {
        const files = projectFiles();
        const opened = openDataAssetDraft(PATH, files.text(PATH)!, STALE_DESCRIPTION, {});
        expect([opened.fields, opened.changes]).toEqual([FIELDS, {addedKeys: [], removedKeys: []}]);
        const edited = withDraftField(opened, "speed", 9);
        const edit = removeSchemaKey(SCHEMA_ROOT, "hud");
        const applied = await applySchemaEditToFile(files, PATH, "Remove schema.hud", edit);
        const draft = draftWithSchemaEdit(edited, edit, applied.saved);
        expect([draft.schema, draft.fields, draft.savedFields, isDraftDirty(draft)]).toEqual([{speed: "number", curve: "Curve"}, {speed: 9, curve: {base: 1}}, {speed: 2, curve: {base: 1}}, true]);
        expect(fieldsToSave(draft, STALE_DESCRIPTION, {})).toEqual(draft.fields);
    });

    test("only described fields that match the asset's schema get value editors until the code is rebuilt", () => {
        expect(editableFieldsOf(HEADER, STALE_DESCRIPTION).map(field => field.key)).toEqual(["curve", "hud"]);
        expect(editableFieldsOf({type: "GameConfig"}, STALE_DESCRIPTION)).toEqual(STALE_DESCRIPTION.fields);
    });

    test("schema rows list nested inline struct keys under their owner, and types entries list their members", () => {
        const document = {...HEADER, fields: FIELDS};
        expect(schemaRowsOf(document).map(row => [row.keyPath, row.label, row.depth, row.members !== undefined])).toEqual([
            ["schema.speed", "number", 0, false], ["schema.curve", "Curve", 0, false], ["schema.hud", "struct", 0, true], ["schema.hud.title", "string", 1, false],
        ]);
        expect(typesEntriesOf(document).map(entry => [entry.name, entry.rows.map(row => row.keyPath)])).toEqual([["Curve", ["types.Curve.base"]]]);
    });
});
