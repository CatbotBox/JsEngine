import {NULL_ENTITY} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {UiFocus} from "@jsengine/engine/ui";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import {EditorAppHierarchy, EditorAppPanel, EditorAppSceneView} from "./components";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {isWithinEntity, isWithinMarked} from "./entityAncestry";
import {EditorAppSystemTree} from "./systemsComponents";

const SCENE_SUBJECT_MARKERS = [EditorAppHierarchy, EditorAppSystemTree, EditorAppSceneView];

export function rememberBlueprintFocus(world: World, blueprints: EditorAppBlueprints): void {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    const moved = focused !== blueprints.lastFocus;
    blueprints.lastFocus = focused;
    if (focused === NULL_ENTITY || !world.entityManager.exists(focused)) return;
    if (isWithinEntity(world, focused, blueprints.placement.canvas) || isWithinMarked(world, focused, EditorAppBlueprintDetails)) {
        blueprints.focused = true;
        if (moved) blueprints.inspect();
        return;
    }
    if (isWithinMarked(world, focused, EditorAppPanel)) blueprints.focused = false;
    if (moved && SCENE_SUBJECT_MARKERS.some(marker => isWithinMarked(world, focused, marker))) blueprints.inspectScene();
}
