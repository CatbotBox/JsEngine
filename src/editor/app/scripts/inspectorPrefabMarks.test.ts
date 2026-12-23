import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiText} from "@jsengine/engine/ui";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, SPRITE} from "./inspectorFixtures";
import {ADDED_COMPONENT_MARK} from "./inspectorOverrideMarks";
import {InspectorTestWorld} from "./inspectorTestHarness";
import {PREFAB_COLOR} from "./prefabColor";

const PREFAB_PATH = "prefabs/sample.prefab.json";
const NO_MARK = "";

describe("the editor app's Inspector prefab override marks", () => {
    let inspector: InspectorTestWorld;
    let instance: Entity;

    function labelColorOf(typeName: string, key: string): TextColor {
        const label = [...inspector.panel.fieldLabels].find(([, marked]) => marked.typeName === typeName && marked.key === key)?.[0];
        if (label === undefined) throw new Error(`no ${typeName}.${key} label`);
        return inspector.component(label, UiText).foreground;
    }

    function markOf(typeName: string): string {
        const marker = [...inspector.panel.componentMarkers].find(([, shownTypeName]) => shownTypeName === typeName)?.[0];
        if (marker === undefined) throw new Error(`no ${typeName} marker`);
        return inspector.component(marker, UiText).text;
    }

    function menuButtonOf(typeName: string): Entity {
        const found = [...inspector.panel.menuButtons].find(([, shownTypeName]) => shownTypeName === typeName);
        if (found === undefined) throw new Error(`no ${typeName} menu button`);
        return found[0];
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        instance = addSampleEntity(inspector.editorWorld, "instance", 1, 0.5);
        inspector.editorWorld.prefabs.set(instance, {sourcePath: PREFAB_PATH, overrides: [`/${SPRITE}.opacity`, `/${LABEL}`], entities: []});
        await inspector.open();
        await inspector.select(instance);
    });

    afterEach(() => inspector.dispose());

    test("an overridden field's label takes the prefab colour and an added component gets the + mark", () => {
        expect([labelColorOf(SPRITE, "opacity"), labelColorOf(SPRITE, "layer")]).toEqual([PREFAB_COLOR, TextColor.DEFAULT]);
        expect([markOf(LABEL), markOf(SPRITE)]).toEqual([ADDED_COMPONENT_MARK, NO_MARK]);
    });

    test("the marks follow the instance's overrides without a rebuild", async () => {
        inspector.editorWorld.prefabs.set(instance, {sourcePath: PREFAB_PATH, overrides: [`/${SPRITE}.layer`], entities: []});
        await inspector.refreshFromWorld();
        expect([labelColorOf(SPRITE, "opacity"), labelColorOf(SPRITE, "layer"), markOf(LABEL)]).toEqual([TextColor.DEFAULT, PREFAB_COLOR, NO_MARK]);
    });

    test("a component's … menu offers Apply and Revert of the instance's overrides", async () => {
        await inspector.click(menuButtonOf(SPRITE));
        const labels = (inspector.panel.menu?.items ?? []).map(item => item.kind === "separator" ? "-" : item.label);
        expect(labels.slice(-3)).toEqual(["-", "Apply Prefab Overrides", "Revert Prefab Overrides"]);
    });
});
