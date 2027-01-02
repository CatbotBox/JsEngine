import {writeFileSync} from "fs";
import {join} from "path";
import {startProject} from "../../../demo/underworks/generated/game";
import {NetworkRoles} from "../../../src/engine/core";
import {runHostedGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";

export const PROCESS_FILE = "world.pid";

export function watchedServerScript(notesFolder: string, build: string): string {
    return `require(${JSON.stringify(__filename)}).runWatchedUnderworks(${JSON.stringify(notesFolder)}); // ${build}`;
}

export function runWatchedUnderworks(notesFolder: string): void {
    writeFileSync(join(notesFolder, PROCESS_FILE), String(process.pid));
    runHostedGameServer(nodePlatform(), {lanAddresses: () => []}, async (world, directory) => {
        await startProject(world, {directory, networkRoles: NetworkRoles.Server, hostSchemas: [{kind: "otherBackendTypes", names: backendTypeNames()}]});
    });
}
