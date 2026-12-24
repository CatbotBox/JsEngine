import type {World} from "../../engine/core/world";
import {LaunchKey} from "../../engine/project/launchKey";
import {LaunchParameters} from "../../engine/project/launchParameters";
import type {PageConnection} from "./worldWorkerPlatform";

export type LaunchParametersPage = Pick<PageConnection, "query"> & Partial<Pick<PageConnection, "launchKeyOrNone" | "forgetQueryParameter">>;

export function installLaunchParameters(world: World, page: LaunchParametersPage): LaunchParameters {
    if (page.launchKeyOrNone !== undefined) world.resources.insert(new LaunchKey(page.launchKeyOrNone));
    return world.resources.insert(LaunchParameters.fromQuery(page.query, name => page.forgetQueryParameter?.(name)));
}
