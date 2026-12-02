import {describe, expect, test} from "../../engine/testing/harness";
import {sceneLoadStatus, sceneSaveStatus} from "./sceneStatusText";

const SCENE_ID = 1;

describe("scene status text", () => {
    test("a clean save names the file only", () => {
        expect(sceneSaveStatus({skippedComponentTypes: [], danglingEntityRefs: [], unsavedAssets: []})).toBe("Saved scene.json");
    });

    test("save warnings list skipped types and at most three paths each", () => {
        expect(sceneSaveStatus({
            skippedComponentTypes: [{typeName: "Spin", entityCount: 1}, {typeName: "Fade", entityCount: 4}],
            danglingEntityRefs: [],
            unsavedAssets: ["entities[1].RenderMesh.mesh", "entities[2].RenderMesh.mesh", "entities[3].RenderMesh.mesh", "entities[4].RenderMesh.mesh"],
        })).toBe("Saved scene.json; skipped Spin (1 entity), Fade (4 entities); "
            + "4 assets without a file saved as null: entities[1].RenderMesh.mesh, entities[2].RenderMesh.mesh, entities[3].RenderMesh.mesh and 1 more");
    });

    test("load status counts entities and lists what was dropped", () => {
        expect(sceneLoadStatus({entityCount: 1, sceneId: SCENE_ID, report: {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: [], droppedComponents: [], changedSchemas: []}})).toBe("Loaded 1 entity");
        expect(sceneLoadStatus({
            entityCount: 12,
            sceneId: SCENE_ID,
            report: {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: ["entities[2].Parent.entity"], droppedComponents: ["entities[2].Parent"], changedSchemas: []},
        })).toBe("Loaded 12 entities; 1 dangling reference loaded as null: entities[2].Parent.entity; 1 dropped component: entities[2].Parent");
    });
});
