import type {World} from "@jsengine/engine/core";
import {LaunchKey, LaunchParameters} from "@jsengine/engine/project";
import {launchedInsideAnEditor} from "../../model/editorNesting";
import {NESTED_EDITOR_RIGHTS, ownerRightsOf} from "../../project/ownerRights";
import type {OwnerRights} from "../../project/ownerRights";

export function launchedOwnerRights(world: World): OwnerRights {
    if (launchedInsideAnEditor(world.resources.tryGet(LaunchParameters))) return NESTED_EDITOR_RIGHTS;
    return ownerRightsOf(world.resources.tryGet(LaunchKey)?.valueOrNone);
}
