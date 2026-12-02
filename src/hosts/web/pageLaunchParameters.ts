import type {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";
import type {PageConnection} from "./worldWorkerPlatform";

export type LaunchParametersPage = Pick<PageConnection, "query">;

export function installLaunchParameters(world: World, page: LaunchParametersPage): LaunchParameters {
    return world.resources.insert(LaunchParameters.fromQuery(page.query));
}
