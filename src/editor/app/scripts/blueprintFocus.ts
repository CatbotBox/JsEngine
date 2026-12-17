import {NULL_ENTITY} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {UiFocus} from "@jsengine/engine/ui";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import {EditorAppPanel} from "./components";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {isWithinEntity, isWithinMarked} from "./entityAncestry";

export function rememberBlueprintFocus(world: World, blueprints: EditorAppBlueprints): void {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (focused === NULL_ENTITY || !world.entityManager.exists(focused)) return;
    if (isWithinEntity(world, focused, blueprints.placement.canvas) || isWithinMarked(world, focused, EditorAppBlueprintDetails)) blueprints.focused = true;
    else if (isWithinMarked(world, focused, EditorAppPanel)) blueprints.focused = false;
}
