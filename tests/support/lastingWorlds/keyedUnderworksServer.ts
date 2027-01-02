import {writeFileSync} from "fs";
import {join} from "path";
import {startProject} from "../../../demo/underworks/generated/game";
import {DiggerKeys} from "../../../demo/underworks/scripts/saving/savedDiggers";
import {NetworkRoles} from "../../../src/engine/core";
import {runHostedGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";

const TEST_KEY = "the-only-digger";

export const PROCESS_FILE = "world.pid";

export function keyedServerScript(notesFolder: string, build: string): string {
    return `require(${JSON.stringify(__filename)}).runKeyedUnderworks(${JSON.stringify(notesFolder)}); // ${build}`;
}

export function runKeyedUnderworks(notesFolder: string): void {
    writeFileSync(join(notesFolder, PROCESS_FILE), String(process.pid));
    runHostedGameServer(nodePlatform(), {lanAddresses: () => []}, async (world, directory) => {
        world.resources.insert(new DiggerKeys()).keyOf = () => TEST_KEY;
        await startProject(world, {directory, networkRoles: NetworkRoles.Server, hostSchemas: [{kind: "otherBackendTypes", names: backendTypeNames()}]});
    });
}
