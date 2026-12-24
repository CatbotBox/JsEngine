import {World} from "@jsengine/engine/core";
import {LaunchKey, LaunchParameters} from "@jsengine/engine/project";
import {expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {SHARE_FROM_LOCALHOST_PAGE, SHARE_FROM_OUTER_EDITOR} from "../../model/projectSharingAccess";
import type {SharingRights} from "../../model/projectSharingAccess";
import {launchedSharingRights} from "./launchedSharingRights";

const KEY = "owner-key";

function rightsWith(query: string, keyOrNone: string | undefined): SharingRights {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(LaunchParameters.fromQuery(query));
    if (keyOrNone !== undefined) world.resources.insert(new LaunchKey(keyOrNone));
    return launchedSharingRights(world);
}

test("only an editor whose page was given the owner's key may share; one without it and one inside Play say where to share instead", () => {
    expect(rightsWith("", KEY)).toEqual({kind: "owner", ownerKey: KEY});
    expect(rightsWith("", undefined)).toEqual({kind: "refused", problem: SHARE_FROM_LOCALHOST_PAGE});
    for (const keyOrNone of [KEY, undefined]) expect(rightsWith("?nesting-depth=1", keyOrNone)).toEqual({kind: "refused", problem: SHARE_FROM_OUTER_EDITOR});
});
