import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UI_PICKER_SYSTEMS, UI_TOGGLE_SYSTEMS, UiText, UiTextField} from "@jsengine/engine/ui";
import {SCHEMA_KEY_NAME_LABEL, SCHEMA_LIST_LABEL, SCHEMA_MEMBERS_LABEL, SCHEMA_NULLABLE_LABEL, SCHEMA_TYPE_LABEL} from "../../model/schemaKeyPrompt";
import type {SchemaKeyAnswer, SchemaKeyOptions} from "../../model/schemaKeyPrompt";
import {INLINE_ENUM_LABEL, schemaTypeOptions} from "../../model/schemaTypeOptions";
import {schemaKeyProblem, schemaTypeProblem} from "../../model/schemaTypeProblems";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppSchemaKeyPromptSystem} from "./schemaKeyPrompt";

const TYPES = {Curve: {base: "number"}};
const ENGINE_ENUM = "UiGlyphSourceKind";
const CONTEXT = {types: TYPES, assetTypes: new Set(["prefab"]), engineEnumMembers: (name: string) => name === ENGINE_ENUM ? ["host"] : undefined};
const ADD_OPTIONS: SchemaKeyOptions = {
    title: "Add a key to schema",
    confirmText: "Add",
    keyName: {initial: "", problem: key => schemaKeyProblem(key, ["speed"])},
    typeOptions: schemaTypeOptions(TYPES, ["prefab"], [ENGINE_ENUM]),
    problem: choice => schemaTypeProblem(choice, CONTEXT),
};
const RETYPE_OPTIONS: SchemaKeyOptions = {...ADD_OPTIONS, title: "Change the type of schema.mood", confirmText: "Change", keyName: undefined, initialChoice: {base: {kind: "enum", members: "Calm|Angry"}, nullable: false, list: true}};
const NOT_ANSWERED = null;

describe("EditorAppSchemaKeyPromptSystem (the name and type of a schema key)", () => {
    let app: DialogTestWorld;
    let answer: SchemaKeyAnswer | undefined | null;

    async function ask(options: SchemaKeyOptions): Promise<void> {
        answer = NOT_ANSWERED;
        void app.project.prompts.askForSchemaKey(options).then(value => answer = value);
        await app.settle();
    }

    beforeEach(() => {
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_PICKER_SYSTEMS, ...UI_TOGGLE_SYSTEMS, EditorAppSchemaKeyPromptSystem]);
    });

    afterEach(() => app.dispose());

    test("asks for a name and a type; Enter in the name answers with the first field kind", async () => {
        await ask(ADD_OPTIONS);
        const texts = app.shownTexts();
        expect([ADD_OPTIONS.title, SCHEMA_KEY_NAME_LABEL, SCHEMA_TYPE_LABEL, SCHEMA_NULLABLE_LABEL, SCHEMA_LIST_LABEL, "Add"].every(text => texts.includes(text))).toBe(true);
        expect(texts.includes(SCHEMA_MEMBERS_LABEL)).toBe(false);
        await app.frame({type: "text", text: " lives "});
        await app.press(Key.Enter);
        expect([answer, app.modalCount]).toEqual([{key: "lives", choice: {base: {kind: "field", fieldKind: "number"}, nullable: false, list: false}}, 0]);
    });

    test("the type is searched among field kinds, assets, types and engine enums, and Nullable and List are set with the choice", async () => {
        await ask(ADD_OPTIONS);
        await app.frame({type: "text", text: "glyphs"});
        await app.pickFrom(app.entityNamed("schemaKeyPrompt.type"), ENGINE_ENUM);
        expect(app.component(app.entityNamed("schemaKeyPrompt.type"), UiText).text).toBe(ENGINE_ENUM);
        await app.click(app.entityNamed("schemaKeyPrompt.list"));
        await app.click(app.entityNamed("schemaKeyPrompt.confirm"));
        expect(answer).toEqual({key: "glyphs", choice: {base: {kind: "named", name: ENGINE_ENUM}, nullable: false, list: true}});
    });

    test("a name already taken and a type that cannot be nullable are explained and keep the dialog open", async () => {
        await ask(ADD_OPTIONS);
        await app.frame({type: "text", text: "speed"});
        await app.press(Key.Enter);
        expect([answer, app.shownTexts().includes("speed is already a key here")]).toEqual([NOT_ANSWERED, true]);
        await app.frame({type: "text", text: "Up"});
        await app.pickFrom(app.entityNamed("schemaKeyPrompt.type"), "boolean");
        await app.click(app.entityNamed("schemaKeyPrompt.nullable"));
        await app.click(app.entityNamed("schemaKeyPrompt.confirm"));
        expect([answer, app.modalCount, app.shownTexts().includes("A boolean cannot be nullable")]).toEqual([NOT_ANSWERED, 1, true]);
        await app.press(Key.Escape);
        expect([answer, app.modalCount]).toEqual([undefined, 0]);
    });

    test("changing a type starts from the current one; an inline enum shows its members and Enter there answers", async () => {
        await ask(RETYPE_OPTIONS);
        expect([app.component(app.entityNamed("schemaKeyPrompt.type"), UiText).text, app.shownTexts().includes(SCHEMA_KEY_NAME_LABEL)]).toEqual([INLINE_ENUM_LABEL, false]);
        const members = app.entityNamed("schemaKeyPrompt.members");
        expect(app.component(members, UiTextField).text).toBe("Calm|Angry");
        await app.typeAndSubmit(members, "Calm|Angry|Sad");
        expect(answer).toEqual({key: "", choice: {base: {kind: "enum", members: "Calm|Angry|Sad"}, nullable: false, list: true}});
    });
});
