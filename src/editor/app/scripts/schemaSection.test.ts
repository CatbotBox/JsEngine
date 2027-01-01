import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key, PointerButton} from "@jsengine/engine/input";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {UiFoldout, UiInteractable, UiText} from "@jsengine/engine/ui";
import {CollabRole} from "../../project/collabProtocol";
import type {EditorSessionExtras} from "../../model/editorSession";
import {NO_VALUES_TEXT} from "./dataAssetDetails";
import {NO_FIELDS_TEXT} from "./inspectorFoldoutParts";
import {NO_SCHEMA_FIELDS_TEXT, NO_TYPES_TEXT} from "../../model/schemaSections";
import {DataAssetsTestWorld, SPEED, TUNING, TUNING_PATH} from "./dataAssetsTestHarness";
import type {TestAssetHeader} from "./dataAssetsTestHarness";

const TUNING_FILE = "tuning.asset.json";
const SCHEMA_HEADER: TestAssetHeader = {type: TUNING, types: {Curve: {base: "number"}}, schema: {[SPEED]: "number", hud: {title: "string"}, curves: ["Curve"]}};
const SCHEMA_FIELDS: SceneJsonObject = {[SPEED]: 2, hud: {title: "Hi"}, curves: []};
const EDITOR: EditorSessionExtras = {};
const GUEST: EditorSessionExtras = {role: CollabRole.Guest};
const EMPTY_HEADER: TestAssetHeader = {type: "Fresh", schema: {}};
const NO_FIELDS: SceneJsonObject = {};

const worlds: DataAssetsTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function selected(header: TestAssetHeader = SCHEMA_HEADER, fields: SceneJsonObject = SCHEMA_FIELDS, extras: EditorSessionExtras = EDITOR): Promise<DataAssetsTestWorld> {
    const app = new DataAssetsTestWorld(new MemoryPlatform());
    worlds.push(app);
    await app.open(header, fields, extras);
    await app.click(app.rowOf(TUNING_FILE)!);
    await app.settle();
    await app.settle();
    return app;
}

async function withOpenSections(extras: EditorSessionExtras = EDITOR): Promise<DataAssetsTestWorld> {
    const app = await selected(SCHEMA_HEADER, SCHEMA_FIELDS, extras);
    for (const section of ["dataAssets.Schema", "dataAssets.Types"]) app.component(app.entityNamed(section), UiFoldout).open = true;
    await app.settle();
    return app;
}

function saved(app: DataAssetsTestWorld): {readonly schema: SceneJsonObject, readonly types?: SceneJsonObject, readonly fields: SceneJsonObject} {
    return JSON.parse(app.files.text(TUNING_PATH)!);
}

function typeText(app: DataAssetsTestWorld, fieldPath: string): string {
    return app.component(app.entityNamed(`dataAssets.${fieldPath}.type`), UiText).text;
}

async function changedOnDisk(app: DataAssetsTestWorld): Promise<void> {
    app.files.announce([TUNING_PATH]);
    await app.settle();
    await app.settle();
}

async function chooseFromMenu(app: DataAssetsTestWorld, fieldPath: string, label: string): Promise<void> {
    await app.click(app.entityNamed(`dataAssets.${fieldPath}.menu`));
    await app.frame({type: "text", text: label});
    await app.press(Key.Enter);
    await app.settle();
}

describe("the Schema and Types sections of the Data Assets panel", () => {
    test("list every field with its type, nested fields under their struct, and the shared types", async () => {
        const app = await withOpenSections();
        expect(["schema.speed", "schema.hud", "schema.hud.title", "schema.curves", "types.Curve", "types.Curve.base"].map(path => typeText(app, path))).toEqual(["number", "struct", "string", "Curve[]", "struct", "number"]);
    });

    test("start closed above a file with values to edit, and open for one without fields yet", async () => {
        const app = await selected();
        expect([app.component(app.entityNamed("dataAssets.Schema"), UiFoldout).open, app.shownTexts().includes("hud")]).toEqual([false, false]);
        const fresh = await selected(EMPTY_HEADER, NO_FIELDS);
        expect([NO_SCHEMA_FIELDS_TEXT, NO_TYPES_TEXT].every(text => fresh.shownTexts().includes(text))).toBe(true);
    });

    test("say that a resource without fields has none yet, and below them that there are no values to edit", async () => {
        const app = await selected({type: TUNING, schema: {}}, NO_FIELDS);
        expect([NO_SCHEMA_FIELDS_TEXT, NO_VALUES_TEXT, NO_FIELDS_TEXT].map(text => app.shownTexts().includes(text))).toEqual([true, true, false]);
    });

    test("Add Field writes the field and its default value to the file as one undoable step, and opens the section", async () => {
        const app = await selected();
        const before = app.files.text(TUNING_PATH);
        await app.click(app.entityNamed("dataAssets.Schema.add"));
        await app.frame({type: "text", text: "lives"});
        await app.pickFrom(app.entityNamed("schemaFieldPrompt.type"), "integer");
        await app.click(app.entityNamed("schemaFieldPrompt.confirm"));
        await app.settle();
        expect([saved(app).schema.lives, saved(app).fields.lives, typeText(app, "schema.lives")]).toEqual(["integer", 0, "integer"]);
        expect(app.component(app.entityNamed("dataAssets.Schema"), UiFoldout).open).toBe(true);
        const undo = app.project.workspace!.undo;
        expect(undo.undoLabel).toBe("Add schema.lives");
        await app.project.workspace!.undoLast();
        await changedOnDisk(app);
        expect([app.files.text(TUNING_PATH), app.shownTexts().includes("lives")]).toEqual([before, false]);
        await app.project.workspace!.redoLast();
        await changedOnDisk(app);
        expect([saved(app).fields.lives, app.shownTexts().includes("lives")]).toEqual([0, true]);
    });

    test("a pressed type changes that field's type, starting from the current one", async () => {
        const app = await withOpenSections();
        await app.click(app.entityNamed("dataAssets.schema.speed.type"));
        expect(app.component(app.entityNamed("schemaFieldPrompt.type"), UiText).text).toBe("number");
        await app.pickFrom(app.entityNamed("schemaFieldPrompt.type"), "integer");
        await app.click(app.entityNamed("schemaFieldPrompt.confirm"));
        await app.settle();
        expect([saved(app).schema[SPEED], saved(app).fields[SPEED], typeText(app, "schema.speed")]).toEqual(["integer", 2, "integer"]);
    });

    test("the row menu renames, removes and adds fields inside a struct; a right click opens the same menu", async () => {
        const app = await withOpenSections();
        await chooseFromMenu(app, "schema.speed", "Rename");
        await app.frame({type: "text", text: "pace"});
        await app.press(Key.Enter);
        await app.settle();
        expect(saved(app).fields).toEqual({pace: 2, hud: {title: "Hi"}, curves: []});
        await chooseFromMenu(app, "schema.hud", "Add Field");
        await app.frame({type: "text", text: "shown"});
        await app.pickFrom(app.entityNamed("schemaFieldPrompt.type"), "boolean");
        await app.click(app.entityNamed("schemaFieldPrompt.confirm"));
        await app.settle();
        expect(saved(app).fields.hud).toEqual({title: "Hi", shown: false});
        await app.click(app.entityNamed("dataAssets.schema.pace.type"), PointerButton.Right);
        await app.frame({type: "text", text: "Remove"});
        await app.press(Key.Enter);
        await app.settle();
        expect(Object.keys(saved(app).schema)).toEqual(["hud", "curves"]);
    });

    test("Add Type asks for a name, struct or enum, and a new struct's first field; a type still in use is not removed", async () => {
        const app = await withOpenSections();
        await app.click(app.entityNamed("dataAssets.Types.add"));
        await app.frame({type: "text", text: "Spawn"});
        await app.press(Key.Enter);
        await app.press(Key.Enter);
        await app.frame({type: "text", text: "count"});
        await app.press(Key.Enter);
        await app.settle();
        expect(saved(app).types).toEqual({Curve: {base: "number"}, Spawn: {count: "number"}});
        await chooseFromMenu(app, "types.Curve", "Remove");
        expect(Object.keys(saved(app).types!)).toEqual(["Curve", "Spawn"]);
    });

    test("a guest who may only look sees the schema without buttons to change it", async () => {
        const app = await withOpenSections(GUEST);
        expect(typeText(app, "schema.speed")).toBe("number");
        const buttons = ["Schema.add", "Types.add", "schema.speed.menu"].map(name => app.component(app.entityNamed(`dataAssets.${name}`), UiInteractable));
        expect(buttons.map(button => button.disabled)).toEqual(buttons.map(() => true));
        expect(app.world.entityManager.hasComponent(app.entityNamed("dataAssets.schema.speed.type"), UiInteractable)).toBe(false);
        await app.click(app.entityNamed("dataAssets.schema.speed"), PointerButton.Right);
        expect(app.shownTexts().includes("Rename")).toBe(false);
    });
});
