import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {EntityQuery} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiPicker, UiRect, UiTextField} from "@jsengine/engine/ui";
import {GRAPH_PATH, interopText, sampleText} from "../../model/blueprints/blueprintTestGraph";
import {CATEGORY_KEY, COMPONENT_NAME_KEY, GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY, PREDICTED_KEY, ROLES_KEY} from "./blueprintGraphSettingDetails";
import {ADD_LISTED_KEY, nameListTypeName} from "./blueprintNameListDetails";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const FIRST_WIDGET = 0;

for (const backend of BACKENDS) {
    describe(`blueprint graph settings in the Inspector in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        async function opened(text: string = sampleText()): Promise<BlueprintViewTestWorld> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            await app.open(GRAPH_PATH, text);
            return app;
        }

        afterEach(() => app.dispose());

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        function named(name: string): Entity {
            let found: Entity | undefined;
            new EntityQuery(app.world, [UiRect]).stream({}, {includeEntity: true, includeDisabled: true}).forEach(({entity}) => {
                if (app.world.entityManager.nameOf(entity) === name) found = entity;
            });
            if (found === undefined) throw new Error(`no entity named ${name}`);
            return found;
        }

        async function typeAndEnter(key: string, text: string): Promise<void> {
            const field = fieldWidget(GRAPH_SETTINGS_TYPE_NAME, key);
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
            await app.click(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY));
            await app.settled();
            await app.pickFrom(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, ROLES_KEY), "Server");
            await app.settled();
            await app.click(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, PREDICTED_KEY));
            await app.settled();
            expect([document().component, document().settings.roles, document().settings.predicted, document().nodes.find(node => node.id === "raise")?.values.event]).toEqual([
                {name: "Runner", category: "Movement", requires: [], includeDisabled: true}, "Server", true, "Runner.scored",
            ]);
            expect(app.canvas.editor.undo.history.doneOldestFirst).toEqual(["Rename Component", "Set Category", "Set Includes Disabled Entities", "Set Roles", "Set Predicted"]);
            expect(app.component(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, COMPONENT_NAME_KEY), UiTextField).text).toBe("Runner");
        });

        test("a name that is not a component name or is already known, or an empty category, warns and shows the old value again", async () => {
            await opened();
            await typeAndEnter(COMPONENT_NAME_KEY, "Velocity");
            expect([document().component.name, app.project.workspace!.status?.level, app.component(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, COMPONENT_NAME_KEY), UiTextField).text]).toEqual(["Mover", "warn", "Mover"]);
            await typeAndEnter(CATEGORY_KEY, " ");
            expect([document().component.category, app.canvas.editor.undo.depth]).toEqual(["Blueprints", 0]);
        });

        test("Requires, Runs after and Runs before offer the known names not listed yet, add the chosen one and remove a listed one, also right after a checkbox click", async () => {
            await opened();
            await app.pickFrom(fieldWidget(nameListTypeName("requires"), ADD_LISTED_KEY), "Health");
            await app.settled();
            await app.pickFrom(fieldWidget(nameListTypeName("after"), ADD_LISTED_KEY), "Motion");
            await app.settled();
            await app.pickFrom(fieldWidget(nameListTypeName("before"), ADD_LISTED_KEY), "Spawner");
            await app.settled();
            expect([document().component.requires, document().settings.after, document().settings.before]).toEqual([["Health"], ["MotionSystem"], ["SpawnerSystem"]]);
            const requiresPicker = fieldWidget(nameListTypeName("requires"), ADD_LISTED_KEY);
            await app.click(requiresPicker);
            await app.settle();
            expect(app.component(requiresPicker, UiPicker).items.map(item => item.label)).toEqual(["LocalPosition", "Velocity"]);
            await app.press(Key.Escape);
            await app.click(fieldWidget(GRAPH_SETTINGS_TYPE_NAME, INCLUDE_DISABLED_KEY));
            await app.settled();
            await app.click(named(`${nameListTypeName("requires")}.0.button`));
            await app.settled();
            expect([document().component.requires, app.canvas.editor.undo.history.doneOldestFirst]).toEqual([
                [], ["Require Component", "Run After System", "Run Before System", "Set Includes Disabled Entities", "Stop Requiring Component"],
            ]);
        });
    });
}
