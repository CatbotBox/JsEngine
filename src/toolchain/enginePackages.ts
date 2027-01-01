import {REPO_ROOT} from "./repoPaths";
import {readEnginePackages} from "./packageManifests";
import type {EnginePackage} from "./packageManifests";

export const ENGINE_PACKAGES: readonly EnginePackage[] = readEnginePackages(REPO_ROOT);
