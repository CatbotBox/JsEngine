import {World} from "@jsengine/engine/core";
import {LaunchKey, LaunchParameters} from "@jsengine/engine/project";
import {expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NESTED_EDITOR_RIGHTS, NO_OWNER_RIGHTS} from "../../project/ownerRights";
import type {OwnerRights} from "../../project/ownerRights";
import {launchedOwnerRights} from "./launchedOwnerRights";

const KEY = "owner-key";

function rightsWith(query: string, keyOrNone: string | undefined): OwnerRights {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(LaunchParameters.fromQuery(query));
    if (keyOrNone !== undefined) world.resources.insert(new LaunchKey(keyOrNone));
    return launchedOwnerRights(world);
}

test("only an editor whose page was given the owner's key has the owner's rights; one without it and one inside Play have none", () => {
    expect(rightsWith("", KEY)).toEqual({kind: "owner", ownerKey: KEY});
    expect(rightsWith("", undefined)).toEqual(NO_OWNER_RIGHTS);
    for (const keyOrNone of [KEY, undefined]) expect(rightsWith("?nesting-depth=1", keyOrNone)).toEqual(NESTED_EDITOR_RIGHTS);
});
