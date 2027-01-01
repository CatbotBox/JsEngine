import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {Parent} from "@jsengine/engine/translation";
import {UiFoldout, UiPicker, UiText, UiTextField} from "@jsengine/engine/ui";
import {GRAPH_PATH, interopText, sampleText} from "../../model/blueprints/blueprintTestGraph";
import {CATEGORY_KEY, COMPONENT_NAME_KEY, GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY, PREDICTED_KEY, ROLES_KEY} from "./blueprintGraphSettingDetails";
import {ADD_LISTED_KEY, SECTION_ADD_TEXT, sectionName} from "./blueprintDetailsSections";
import {NEW_RESOURCE_BUTTON_NAME, NEW_RESOURCE_TEXT, NO_FUNCTIONS_TEXT, NO_VARIABLES_TEXT} from "./blueprintGraphDetails";
import {NAME_LIST_LOOKS, nameListTypeName, REQUIRES_SECTION_KEY} from "./blueprintNameListDetails";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";

const GRAPH_SECTIONS = ["Graph", "Requires", "Order", "Variables", "Resources", "Functions", "Debugging"];
const GRAPH_LABELS = ["Name", "Category", "Roles", "Include disabled", "Predicted"];
const NO_TOGGLE_TEXT = "";
const MANIFEST_PATH = "jsengine.project.json";
const MANIFEST_TEXT = `{"name": "Fixture", "resources": [{"type": "Tuning", "path": "assets/tuning.asset.json"}]}\n`;
const RESOURCE_PATH = "assets/score.asset.json";
const PROMPT_STEPS = 20;

describe("blueprint graph settings in the Inspector", () => {
    let app: BlueprintViewTestWorld;

    async function opened(text: string = sampleText()): Promise<BlueprintViewTestWorld> {
        app = new BlueprintViewTestWorld(new MemoryPlatform(), "pixels");
        await app.open(GRAPH_PATH, text);
        return app;
    }

    afterEach(() => app.dispose());

    function textOf(name: string): string {
        return app.component(app.entityNamed(name), UiText).text;
    }

    async function typeAndEnter(key: string, text: string): Promise<void> {
        const field = app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, key);
        await app.focus(field);
        app.component(field, UiTextField).text = "";
        await app.frame({type: "text", text});
        await app.press(Key.Enter);
        await app.settled();
    }

    function document() {
        return app.canvas.editor.document!;
    }

    test("the component's name, category, disabled entities, roles and Predicted are edited in their rows, one undo step each", async () => {
        await opened(interopText());
        await typeAndEnter(COMPONENT_NAME_KEY, "runner");
        await typeAndEnter(CATEGORY_KEY, "Movement");
        await app.click(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY));
        await app.settled();
        await app.pickFrom(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, ROLES_KEY), "Server");
        await app.settled();
        await app.click(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, PREDICTED_KEY));
        await app.settled();
        expect([document().component, document().settings.roles, document().settings.predicted, document().nodes.find(node => node.id === "raise")?.values.event]).toEqual([
            {name: "Runner", category: "Movement", requires: [], includeDisabled: true}, "Server", true, "Runner.scored",
        ]);
        expect(app.canvas.editor.undo.history.doneOldestFirst).toEqual(["Rename Component", "Set Category", "Set Includes Disabled Entities", "Set Roles", "Set Predicted"]);
        expect(app.component(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, COMPONENT_NAME_KEY), UiTextField).text).toBe("Runner");
    });

    test("a name that is not a component name or is already known, or an empty category, warns and shows the old value again", async () => {
        await opened();
        await typeAndEnter(COMPONENT_NAME_KEY, "Velocity");
        expect([document().component.name, app.project.workspace!.status?.level, app.component(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, COMPONENT_NAME_KEY), UiTextField).text]).toEqual(["Mover", "warn", "Mover"]);
        await typeAndEnter(CATEGORY_KEY, " ");
        expect([document().component.category, app.canvas.editor.undo.depth]).toEqual(["Blueprints", 0]);
    });

    test("Requires, Runs after and Runs before offer the known names not listed yet, add the chosen one and remove a listed one, also right after a checkbox click", async () => {
        await opened();
        await app.pickFrom(app.fieldWidget(nameListTypeName("requires"), ADD_LISTED_KEY), "Health");
        await app.settled();
        await app.pickFrom(app.fieldWidget(nameListTypeName("after"), ADD_LISTED_KEY), "Motion");
        await app.settled();
        await app.pickFrom(app.fieldWidget(nameListTypeName("before"), ADD_LISTED_KEY), "Spawner");
        await app.settled();
        expect([document().component.requires, document().settings.after, document().settings.before]).toEqual([["Health"], ["MotionSystem"], ["SpawnerSystem"]]);
        const requiresPicker = app.fieldWidget(nameListTypeName("requires"), ADD_LISTED_KEY);
        await app.click(requiresPicker);
        await app.settle();
        expect(app.component(requiresPicker, UiPicker).items.map(item => item.label)).toEqual(["LocalPosition", "Velocity"]);
        await app.press(Key.Escape);
        await app.click(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY));
        await app.settled();
        await app.click(app.entityNamed(`${nameListTypeName("requires")}.0.button`));
        await app.settled();
        expect([document().component.requires, app.canvas.editor.undo.history.doneOldestFirst]).toEqual([
            [], ["Require Component", "Run After System", "Run Before System", "Set Includes Disabled Entities", "Stop Requiring Component"],
        ]);
    });

    test("the Inspector groups the graph into sections whose headers hold the list Add, labels each row in sentence case and says when a list is empty", async () => {
        await opened();
        expect(app.detailsSectionHeadings()).toEqual(GRAPH_SECTIONS);
        expect(GRAPH_LABELS.map((_, index) => textOf(`${GRAPH_SETTINGS_TYPE_NAME}.${[COMPONENT_NAME_KEY, CATEGORY_KEY, ROLES_KEY, INCLUDE_DISABLED_KEY, PREDICTED_KEY][index]}.label`))).toEqual(GRAPH_LABELS);
        expect([INCLUDE_DISABLED_KEY, PREDICTED_KEY].map(key => app.component(app.fieldWidget(GRAPH_SETTINGS_TYPE_NAME, key), UiText).text)).toEqual([NO_TOGGLE_TEXT, NO_TOGGLE_TEXT]);
        const requiresSection = app.entityNamed(sectionName(REQUIRES_SECTION_KEY)), requiresPicker = app.fieldWidget(nameListTypeName("requires"), ADD_LISTED_KEY);
        const trailing = app.component(requiresSection, UiFoldout).trailing;
        expect([app.component(requiresPicker, Parent).entity === trailing, app.world.entityManager.nameOf(trailing), app.component(requiresPicker, UiText).text])
            .toEqual([true, `${sectionName(REQUIRES_SECTION_KEY)}.trailing`, SECTION_ADD_TEXT]);
        expect([`${nameListTypeName("requires")}.empty`, `${nameListTypeName("after")}.empty`, `${nameListTypeName("before")}.empty`, "functions.empty", "blueprint.variable.0.item.text"].map(textOf))
            .toEqual([NAME_LIST_LOOKS.requires.emptyText, NAME_LIST_LOOKS.after.emptyText, NAME_LIST_LOOKS.before.emptyText, NO_FUNCTIONS_TEXT, "amount"]);
    });

    test("a graph without variables says how to add one", async () => {
        await opened(JSON.stringify({...JSON.parse(sampleText()), variables: []}));
        expect(textOf("variables.empty")).toBe(NO_VARIABLES_TEXT);
    });

    async function asked() {
        const {pending} = app.project.prompts;
        for (let step = 0; step < PROMPT_STEPS && pending.length === 0; step++) await app.settle();
        return pending.shift()!;
    }

    test("New resource… asks for a name no one uses and a path, writes the resource and lists it in the project, and one undo takes both back", async () => {
        await opened();
        await app.files.write(MANIFEST_PATH, MANIFEST_TEXT);
        expect(textOf(NEW_RESOURCE_BUTTON_NAME)).toBe(NEW_RESOURCE_TEXT);
        await app.click(app.entityNamed(NEW_RESOURCE_BUTTON_NAME));
        const named = await asked();
        expect([named.options.title, named.options.validate?.("Tuning"), named.options.validate?.("Score")]).toEqual(["New resource", "Tuning is already the name of a resource, component or asset type", undefined]);
        named.answer("Score");
        const placed = await asked();
        expect([placed.options.title, placed.options.initialValue]).toEqual(["New Score resource", RESOURCE_PATH]);
        placed.answer(RESOURCE_PATH);
        for (let step = 0; step < PROMPT_STEPS && app.files.text(RESOURCE_PATH) === undefined; step++) await app.settle();
        await app.settle();
        const undo = app.project.workspace!.undo;
        expect([app.files.json(MANIFEST_PATH), undo.undoLabel]).toEqual([{name: "Fixture", resources: [{type: "Tuning", path: "assets/tuning.asset.json"}, {type: "Score", path: RESOURCE_PATH}]}, "Create Score Resource"]);
        await undo.undo();
        expect([app.files.text(RESOURCE_PATH), app.files.text(MANIFEST_PATH)]).toEqual([undefined, MANIFEST_TEXT]);
    });

    test("a collapsed section stays collapsed when the Inspector is rebuilt", async () => {
        await opened();
        await app.click(app.entityNamed(`${sectionName(REQUIRES_SECTION_KEY)}.header`));
        await app.settled();
        expect(app.component(app.entityNamed(sectionName(REQUIRES_SECTION_KEY)), UiFoldout).open).toBe(false);
        await app.pickFrom(app.fieldWidget(nameListTypeName("after"), ADD_LISTED_KEY), "Motion");
        await app.settled();
        expect([document().settings.after, app.component(app.entityNamed(sectionName(REQUIRES_SECTION_KEY)), UiFoldout).open]).toEqual([["MotionSystem"], false]);
    });
});
