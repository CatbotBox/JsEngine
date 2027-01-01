import {join} from "path";
import {ENGINE_PACKAGES} from "../enginePackages";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments} from "../publicEntryPoints";
import type {EnginePackage} from "../packageManifests";
import {SOURCE_ROOT} from "../repoPaths";

const FOLDERS_OF_OTHER_HOSTS: readonly string[] = ["toolchain", "editor/desktop", "hosts/terminal", "hosts/terminalInput", "hosts/server", "hosts/desktop"];
const TEST_HELPERS_FOLDER = "testing";
const SEPARATOR = "/";

function runsInBrowsers(entryPoint: string): boolean {
    const isOtherHost = FOLDERS_OF_OTHER_HOSTS.some(folder => entryPoint === folder || entryPoint.startsWith(folder + SEPARATOR));
    return !isOtherHost && !entryPointSegments(entryPoint).includes(TEST_HELPERS_FOLDER);
}

export function browserEntryPoints(packages: readonly EnginePackage[] = ENGINE_PACKAGES): string[] {
    return packages.flatMap(enginePackage => enginePackage.entryPoints).filter(runsInBrowsers);
}

export function entryPointBarrel(entryPoint: string): string {
    return join(SOURCE_ROOT, ...entryPointSegments(entryPoint), ENTRY_POINT_BARREL_FILE);
}
