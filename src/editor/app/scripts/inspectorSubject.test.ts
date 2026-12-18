import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiListRow, UiRect, UiTreeViewState} from "@jsengine/engine/ui";
import type {BlueprintPoint} from "../../model/blueprints";
import {GRAPH_PATH, sampleText} from "../../model/blueprints/blueprintTestGraph";
import type {InspectorSubject} from "../../model/inspectedSubject";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {HIERARCHY_TREE_NAME} from "./hierarchyTestHarness";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const PARTS_OF: Readonly<Record<InspectorSubject, string>> = {entity: "inspectorEntityParts", system: "systemInspector", blueprint: "blueprintDetails"};
const SUBJECTS: readonly InspectorSubject[] = ["entity", "system", "blueprint"];
const SELECTED_SYSTEM = "MoverSystem";

for (const backend of BACKENDS) {
    describe(`the Inspector beside a blueprint graph in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        afterEach(() => app.dispose());

        function shownSubjects(): InspectorSubject[] {
            return SUBJECTS.filter(subject => app.world.entityManager.isEnabled(app.entity(PARTS_OF[subject])));
        }

        function hierarchyRow(entity: Entity): Entity {
            const tree = app.entity(HIERARCHY_TREE_NAME);
            const index = app.component(tree, UiTreeViewState).rowOfKey.get(entity);
            let found: Entity | undefined;
            new EntityQuery(app.world, [UiListRow, UiRect]).stream({read: {row: UiListRow}}, {includeEntity: true}).forEach(({entity: rowEntity, row}) => {
                if (row.list === tree && row.index === index) found = rowEntity;
            });
            if (found === undefined) throw new Error(`the Hierarchy shows no row for entity ${entity}`);
            return found;
        }

        async function clickGraph(nodeId: string): Promise<void> {
            const box = nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!;
            const placed = app.project.blueprints.placement.box!;
            const at: BlueprintPoint = {x: placed.left + box.left + box.width * HALF, y: placed.top + box.top + box.header * HALF};
            await app.frame({type: "pointerMove", ...at, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, ...at, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Left, ...at, ...NO_MODIFIERS});
        }

        test("it follows the last subject chosen: an entity picked in the Hierarchy, a node clicked on the graph, the same entity's row again, then a system", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend).withHierarchy();
            const player = app.editorWorld.add("player");
            await app.open(GRAPH_PATH, sampleText());
            expect(shownSubjects()).toEqual(["blueprint"]);
            await app.click(hierarchyRow(player));
            expect([app.project.workspace!.selection, shownSubjects()]).toEqual([[player], ["entity"]]);
            await clickGraph("tick");
            expect([app.canvas.editor.selection.nodes, shownSubjects()]).toEqual([["tick"], ["blueprint"]]);
            await app.click(hierarchyRow(player));
            expect(shownSubjects()).toEqual(["entity"]);
            await clickGraph("tick");
            app.project.workspace!.selectSystem(SELECTED_SYSTEM);
            await app.frame();
            expect(shownSubjects()).toEqual(["system"]);
            await app.project.blueprints.close(GRAPH_PATH);
            await app.frame();
            expect(shownSubjects()).toEqual(["system"]);
        });
    });
}
