import {NetworkRoles} from "../../../engine/core/networkRoles";
import {isBlueprintRoles} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintRoles} from "../../../engine/blueprints/blueprintDocument";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintState} from "./blueprintGraphJson";
import {withRenamesApplied} from "./blueprintRenameRewrites";
import {blueprintRenamesOf} from "./blueprintRenames";

export type BlueprintNameList = "requires" | "after" | "before";

type GraphPart = "component" | "settings";

export const BLUEPRINT_NAME_LISTS: readonly BlueprintNameList[] = ["requires", "after", "before"];
export const BLUEPRINT_ROLES: readonly BlueprintRoles[] = Object.keys(NetworkRoles).filter(isBlueprintRoles);

const LIST_PARTS: Readonly<Record<BlueprintNameList, GraphPart>> = {requires: "component", after: "settings", before: "settings"};
const NO_PART: SceneJsonObject = {};
const NO_ITEMS: readonly SceneJsonValue[] = [];

function partOf(state: BlueprintState, part: GraphPart): SceneJsonObject {
    const value = state[part];
    return isSceneJsonObject(value) ? value : NO_PART;
}

function withPartValue(state: BlueprintState, part: GraphPart, key: string, value: SceneJsonValue): BlueprintState {
    return {...state, [part]: {...partOf(state, part), [key]: value}};
}

function listItemsOf(state: BlueprintState, list: BlueprintNameList): readonly SceneJsonValue[] {
    const value = partOf(state, LIST_PARTS[list])[list];
    return Array.isArray(value) ? value : NO_ITEMS;
}

export function withComponentName(state: BlueprintState, name: string): BlueprintState {
    const renamed = withPartValue(state, "component", "name", name);
    return withRenamesApplied(renamed, blueprintRenamesOf(state, renamed));
}

export function withComponentCategory(state: BlueprintState, category: string): BlueprintState {
    return withPartValue(state, "component", "category", category);
}

export function withIncludeDisabled(state: BlueprintState, included: boolean): BlueprintState {
    return withPartValue(state, "component", "includeDisabled", included);
}

export function withRoles(state: BlueprintState, roles: BlueprintRoles): BlueprintState {
    return withPartValue(state, "settings", "roles", roles);
}

export function withPredicted(state: BlueprintState, predicted: boolean): BlueprintState {
    return withPartValue(state, "settings", "predicted", predicted);
}

export function namesListedIn(state: BlueprintState, list: BlueprintNameList): readonly string[] {
    return listItemsOf(state, list).filter((item): item is string => typeof item === "string");
}

export function withNameListed(state: BlueprintState, list: BlueprintNameList, name: string): BlueprintState {
    const items = listItemsOf(state, list);
    return items.includes(name) ? state : withPartValue(state, LIST_PARTS[list], list, [...items, name]);
}

export function withoutListedName(state: BlueprintState, list: BlueprintNameList, index: number): BlueprintState {
    const items = listItemsOf(state, list);
    return index < 0 || index >= items.length ? state : withPartValue(state, LIST_PARTS[list], list, items.filter((_, at) => at !== index));
}
