import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UI_PICKER_SYSTEMS, UI_TOGGLE_SYSTEMS, UiText, UiTextField} from "@jsengine/engine/ui";
import {SCHEMA_FIELD_NAME_LABEL, SCHEMA_LIST_LABEL, SCHEMA_MEMBERS_LABEL, SCHEMA_NULLABLE_LABEL, SCHEMA_TYPE_LABEL} from "../../model/schemaFieldPrompt";
import type {SchemaFieldAnswer, SchemaFieldOptions} from "../../model/schemaFieldPrompt";
import {INLINE_ENUM_LABEL, schemaTypeOptions} from "../../model/schemaTypeOptions";
import {schemaFieldProblem, schemaTypeProblem} from "../../model/schemaTypeProblems";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppSchemaFieldPromptSystem} from "./schemaFieldPrompt";

const TYPES = {Curve: {base: "number"}};
const ENGINE_ENUM = "UiGlyphSourceKind";
const CONTEXT = {types: TYPES, assetTypes: new Set(["prefab"]), engineEnumMembers: (name: string) => name === ENGINE_ENUM ? ["host"] : undefined};
const ADD_OPTIONS: SchemaFieldOptions = {
    title: "Add a field to schema",
    confirmText: "Add",
    fieldName: {initial: "", problem: key => schemaFieldProblem(key, ["speed"])},
    typeOptions: schemaTypeOptions(TYPES, ["prefab"], [ENGINE_ENUM]),
    problem: choice => schemaTypeProblem(choice, CONTEXT),
};
const RETYPE_OPTIONS: SchemaFieldOptions = {...ADD_OPTIONS, title: "Change the type of schema.mood", confirmText: "Change", fieldName: undefined, initialChoice: {base: {kind: "enum", members: "Calm|Angry"}, nullable: false, list: true}};
const NOT_ANSWERED = null;

describe("EditorAppSchemaFieldPromptSystem (the name and type of a schema field)", () => {
    let app: DialogTestWorld;
    let answer: SchemaFieldAnswer | undefined | null;

    async function ask(options: SchemaFieldOptions): Promise<void> {
        answer = NOT_ANSWERED;
        void app.project.prompts.askForSchemaField(options).then(value => answer = value);
        await app.settle();
    }

    beforeEach(() => {
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_PICKER_SYSTEMS, ...UI_TOGGLE_SYSTEMS, EditorAppSchemaFieldPromptSystem]);
    });

    afterEach(() => app.dispose());

    test("asks for a name and a type; Enter in the name answers with the first field kind", async () => {
        await ask(ADD_OPTIONS);
        const texts = app.shownTexts();
        expect([ADD_OPTIONS.title, SCHEMA_FIELD_NAME_LABEL, SCHEMA_TYPE_LABEL, SCHEMA_NULLABLE_LABEL, SCHEMA_LIST_LABEL, "Add"].every(text => texts.includes(text))).toBe(true);
        expect(texts.includes(SCHEMA_MEMBERS_LABEL)).toBe(false);
        await app.frame({type: "text", text: " lives "});
        await app.press(Key.Enter);
        expect([answer, app.modalCount]).toEqual([{key: "lives", choice: {base: {kind: "field", fieldKind: "number"}, nullable: false, list: false}}, 0]);
    });

    test("the type is searched among field kinds, assets, types and engine enums, and Nullable and List are set with the choice", async () => {
        await ask(ADD_OPTIONS);
        await app.frame({type: "text", text: "glyphs"});
        await app.pickFrom(app.entityNamed("schemaFieldPrompt.type"), ENGINE_ENUM);
        expect(app.component(app.entityNamed("schemaFieldPrompt.type"), UiText).text).toBe(ENGINE_ENUM);
        await app.click(app.entityNamed("schemaFieldPrompt.list"));
        await app.click(app.entityNamed("schemaFieldPrompt.confirm"));
        expect(answer).toEqual({key: "glyphs", choice: {base: {kind: "named", name: ENGINE_ENUM}, nullable: false, list: true}});
    });

    test("a name already taken and a type that cannot be nullable are explained and keep the dialog open", async () => {
        await ask(ADD_OPTIONS);
        await app.frame({type: "text", text: "speed"});
        await app.press(Key.Enter);
        expect([answer, app.shownTexts().includes("speed is already a field here")]).toEqual([NOT_ANSWERED, true]);
        await app.frame({type: "text", text: "Up"});
        await app.pickFrom(app.entityNamed("schemaFieldPrompt.type"), "boolean");
        await app.click(app.entityNamed("schemaFieldPrompt.nullable"));
        await app.click(app.entityNamed("schemaFieldPrompt.confirm"));
        expect([answer, app.modalCount, app.shownTexts().includes("A boolean cannot be nullable")]).toEqual([NOT_ANSWERED, 1, true]);
        await app.press(Key.Escape);
        expect([answer, app.modalCount]).toEqual([undefined, 0]);
    });

    test("changing a type starts from the current one; an inline enum shows its members and Enter there answers", async () => {
        await ask(RETYPE_OPTIONS);
        expect([app.component(app.entityNamed("schemaFieldPrompt.type"), UiText).text, app.shownTexts().includes(SCHEMA_FIELD_NAME_LABEL)]).toEqual([INLINE_ENUM_LABEL, false]);
        const members = app.entityNamed("schemaFieldPrompt.members");
        expect(app.component(members, UiTextField).text).toBe("Calm|Angry");
        await app.typeAndSubmit(members, "Calm|Angry|Sad");
        expect(answer).toEqual({key: "", choice: {base: {kind: "enum", members: "Calm|Angry|Sad"}, nullable: false, list: true}});
    });
});
