import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {UiInteractable, UiText, UiTooltip} from "@jsengine/engine/ui";
import {READ_ONLY_GUEST_REASON} from "../../model/guestAccess";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, SPRITE} from "./inspectorFixtures";
import {EditorAppInspectorPrefabBarSystem, OPEN_PREFAB_TOOLTIP, PREFAB_BAR_NAMES, REVERT_PREFAB_TOOLTIP} from "./inspectorPrefabBar";
import {InspectorTestWorld} from "./inspectorTestHarness";

const PREFAB_PATH = "prefabs/sample.prefab.json";
const OTHER_PREFAB_PATH = "prefabs/other.prefab.json";
const BAR = "inspectorPrefab";

describe("the editor app's Inspector prefab bar", () => {
    let inspector: InspectorTestWorld;
    let instance: Entity, other: Entity, plain: Entity;

    function part(name: string): Entity {
        const found = inspector.entitiesNamed(name);
        if (found.length !== 1) throw new Error(`${found.length} entities are named ${name}`);
        return found[0];
    }

    function textOf(name: string): string {
        return inspector.component(part(name), UiText).text;
    }

    function barShown(): boolean {
        return inspector.world.entityManager.isEnabled(inspector.entity(BAR));
    }

    function disabledButtons(): string[] {
        return [PREFAB_BAR_NAMES.apply, PREFAB_BAR_NAMES.revert].filter(name => inspector.component(part(name), UiInteractable).disabled);
    }

    async function click(name: string): Promise<void> {
        await inspector.click(part(name));
        await inspector.settle();
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform(), [EditorAppInspectorPrefabBarSystem]);
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        instance = addSampleEntity(inspector.editorWorld, "instance", 1, 0.5);
        plain = addSampleEntity(inspector.editorWorld, "plain", 2, 0.5);
        inspector.editorWorld.prefabs.set(instance, {sourcePath: PREFAB_PATH, overrides: [`/${SPRITE}.opacity`, `/${LABEL}`], entities: []});
        other = addSampleEntity(inspector.editorWorld, "other", 3, 0.5);
        inspector.editorWorld.prefabs.set(other, {sourcePath: OTHER_PREFAB_PATH, overrides: [], entities: []});
        await inspector.open();
    });

    afterEach(() => inspector.dispose());

    test("an instance shows its prefab's path and the number of overrides; a plain entity has no bar", async () => {
        await inspector.select(plain);
        expect(barShown()).toBe(false);
        await inspector.select(instance);
        expect([barShown(), textOf(PREFAB_BAR_NAMES.path), textOf(PREFAB_BAR_NAMES.overrides), inspector.component(part(PREFAB_BAR_NAMES.open), UiTooltip).text])
            .toEqual([true, PREFAB_PATH, "2 overrides", OPEN_PREFAB_TOOLTIP]);
        inspector.editorWorld.prefabs.set(instance, {sourcePath: PREFAB_PATH, overrides: [`/${LABEL}`], entities: []});
        await inspector.refreshFromWorld();
        expect(textOf(PREFAB_BAR_NAMES.overrides)).toBe("1 override");
        await inspector.select(instance, plain);
        expect(barShown()).toBe(false);
    });

    test("an instance of another prefab shows that prefab", async () => {
        await inspector.select(instance);
        await inspector.select(other);
        expect([textOf(PREFAB_BAR_NAMES.path), textOf(PREFAB_BAR_NAMES.overrides)]).toEqual([OTHER_PREFAB_PATH, "0 overrides"]);
    });

    test("Select shows the file in the Project panel, Revert All and Apply All change this instance", async () => {
        const changed: [string, Entity][] = [];
        Object.assign(inspector.workspace, {
            revertPrefab: (root: Entity) => void changed.push(["revert", root]),
            applyPrefab: (root: Entity) => void changed.push(["apply", root]),
        });
        await inspector.select(instance);
        await click(PREFAB_BAR_NAMES.select);
        expect(inspector.workspace.revealedPath).toBe(PREFAB_PATH);
        await click(PREFAB_BAR_NAMES.revert);
        await click(PREFAB_BAR_NAMES.apply);
        expect(changed).toEqual([["revert", instance], ["apply", instance]]);
    });

    test("a read-only guest sees both buttons disabled with the reason", async () => {
        await inspector.select(instance);
        expect(disabledButtons()).toEqual([]);
        expect(inspector.component(part(PREFAB_BAR_NAMES.revert), UiTooltip).text).toBe(REVERT_PREFAB_TOOLTIP);
        Object.defineProperty(inspector.workspace, "readOnly", {value: true});
        await inspector.settle();
        expect(disabledButtons()).toEqual([PREFAB_BAR_NAMES.apply, PREFAB_BAR_NAMES.revert]);
        expect(inspector.component(part(PREFAB_BAR_NAMES.revert), UiTooltip).text).toBe(READ_ONLY_GUEST_REASON);
    });
});
