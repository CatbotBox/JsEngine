import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene/componentCategories";
import type {EditorComponentDescription, EditorResourceDescription} from "../editorProtocol";
import {addableComponentGroups} from "../model/addableComponents";
import {isHiddenComponent, isHiddenResource} from "../model/componentVisibility";
import {isCreatableDataAssetType} from "../model/dataAssetDrafts";

function described(typeName: string, category: string): EditorComponentDescription {
    return {typeName, persistence: "fields", fields: [], inferred: false, category};
}

const SCENE_INSTANCE = described("SceneInstance", ENGINE_COMPONENT_CATEGORIES.scene);
const PREFAB_INSTANCE = described("PrefabInstance", ENGINE_COMPONENT_CATEGORIES.prefab);
const SHIP = described("Ship", "Game");
const ACTIVE_SCENE: EditorResourceDescription = {typeName: "ActiveScene", fields: [], category: ENGINE_COMPONENT_CATEGORIES.scene};
const TUNING: EditorResourceDescription = {typeName: "Tuning", fields: []};

describe("component visibility", () => {
    test("scene membership is hidden by its category, other components are not", () => {
        expect(isHiddenComponent(SCENE_INSTANCE)).toBe(true);
        expect(isHiddenComponent(PREFAB_INSTANCE)).toBe(false);
        expect(isHiddenComponent(SHIP)).toBe(false);
        expect(isHiddenComponent(undefined)).toBe(false);
    });

    test("the active scene resource is hidden by its category from Settings and Create > Data Asset", () => {
        expect(isHiddenResource(ACTIVE_SCENE)).toBe(true);
        expect(isHiddenResource(TUNING)).toBe(false);
        expect(isHiddenResource(undefined)).toBe(false);
        expect(isCreatableDataAssetType(ACTIVE_SCENE)).toBe(false);
        expect(isCreatableDataAssetType(TUNING)).toBe(true);
    });

    test("Add Component never offers a hidden component", () => {
        const groups = addableComponentGroups([SCENE_INSTANCE, PREFAB_INSTANCE, SHIP], new Set(), "");
        expect(groups.map(group => group.category)).toEqual(["Game", ENGINE_COMPONENT_CATEGORIES.prefab]);
        expect(addableComponentGroups([SCENE_INSTANCE], new Set(), "scene")).toEqual([]);
    });

    test("Add Component leaves out tween curve companions, which the tween's ease manages, but not a lone Tween…Curve", () => {
        const animation = ENGINE_COMPONENT_CATEGORIES.animation;
        const schemas = [described("TweenPosition", animation), described("TweenPositionCurve", animation), described("TweenOrphanCurve", animation)];
        const offered = addableComponentGroups(schemas, new Set(), "").flatMap(group => group.components.map(component => component.typeName));
        expect(offered).toEqual(["TweenOrphanCurve", "TweenPosition"]);
    });
});
