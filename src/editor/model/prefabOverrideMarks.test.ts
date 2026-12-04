import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntityDetails, EditorEntitySummary} from "../editorProtocol";
import {CommandRegistry} from "./commandRegistry";
import type {SelectionDetails} from "./editorRefresh";
import {prefabMenuEntries, registerPrefabCommands} from "./prefabCommands";
import {NO_OVERRIDE_MARKS, prefabInstanceTargetOf, prefabOverrideMarksOf} from "./prefabOverrideMarks";
import {WorkspaceCommandScope} from "./workspaceCommandScope";

const ROOT = 1 as Entity;
const CHILD = 2 as Entity;
const SOURCE_PATH = "prefabs/ship.prefab.json";
const OVERRIDES = ["0/Sprite.tint", "0/Thruster", "/Sprite.opacity"];
const NO_WORKSPACE = undefined;

function summary(entity: Entity, parent: Entity | null, siblingIndex: number): EditorEntitySummary {
    return {entity, recordId: null, name: null, enabled: true, parent, siblingIndex, prefabSourcePath: parent === null ? SOURCE_PATH : null, componentTypeNames: [], sceneId: 1};
}

const SUMMARIES = new Map([[ROOT, summary(ROOT, null, 0)], [CHILD, summary(CHILD, ROOT, 0)]]);

function selected(...entities: Entity[]): SelectionDetails {
    const details: EditorEntityDetails[] = entities.map(entity => ({...SUMMARIES.get(entity)!, components: []}));
    return {details, overrides: {sourcePath: SOURCE_PATH, overrides: OVERRIDES}, overridesRoot: ROOT, systems: undefined};
}

describe("prefab override marks", () => {
    test("a child of an instance marks its overridden fields and added components by its path under the root", () => {
        const marks = prefabOverrideMarksOf(selected(CHILD), entity => SUMMARIES.get(entity));
        expect([...marks.fieldKeys("Sprite")]).toEqual(["tint"]);
        expect([marks.componentOverridden("Thruster"), marks.componentOverridden("Sprite")]).toEqual([true, false]);
        expect([...prefabOverrideMarksOf(selected(ROOT), entity => SUMMARIES.get(entity)).fieldKeys("Sprite")]).toEqual(["opacity"]);
    });

    test("a multi-selection has no marks and no instance target", () => {
        expect(prefabOverrideMarksOf(selected(ROOT, CHILD), entity => SUMMARIES.get(entity))).toBe(NO_OVERRIDE_MARKS);
        expect(prefabInstanceTargetOf(selected(ROOT, CHILD))).toBe(undefined);
        expect(prefabInstanceTargetOf(selected(CHILD))).toEqual({root: ROOT, sourcePath: SOURCE_PATH, overrideCount: OVERRIDES.length});
    });

    test("the prefab menu entries are Apply and Revert after a separator, and none without an instance", () => {
        const commands = registerPrefabCommands(new WorkspaceCommandScope(new CommandRegistry(), () => NO_WORKSPACE));
        const target = prefabInstanceTargetOf(selected(CHILD));
        expect(prefabMenuEntries(commands, target).map(entry => typeof entry === "string" ? entry : entry.kind === "command" ? entry.state().label : entry.label)).toEqual(["separator", "Apply Prefab Overrides", "Revert Prefab Overrides"]);
        expect(prefabMenuEntries(commands, undefined)).toEqual([]);
    });
});
