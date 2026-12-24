import type {World} from "@jsengine/engine/core";
import {LaunchKey, LaunchParameters} from "@jsengine/engine/project";
import {launchedInsideAnEditor} from "../../model/editorNesting";
import {SHARE_FROM_OUTER_EDITOR, sharingRightsOf} from "../../model/projectSharingAccess";
import type {SharingRights} from "../../model/projectSharingAccess";

export function launchedSharingRights(world: World): SharingRights {
    if (launchedInsideAnEditor(world.resources.tryGet(LaunchParameters))) return {kind: "refused", problem: SHARE_FROM_OUTER_EDITOR};
    return sharingRightsOf(world.resources.tryGet(LaunchKey)?.valueOrNone);
}
