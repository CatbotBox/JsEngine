import {join} from "path";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {PARENT_COMPONENT_NAME, parseSceneDocument} from "../../engine/scene";

export type PrefabRootComponents = (path: string) => ReadonlySet<string> | undefined;

const SINGLE_ROOT = 1;
const PREFAB_INSTANCE_COMPONENT = "PrefabInstance";

function rootComponentsIn(text: string, path: string): ReadonlySet<string> | undefined {
    const roots = parseSceneDocument(text, path).entities.filter(record => !Object.hasOwn(record.components, PARENT_COMPONENT_NAME));
    if (roots.length !== SINGLE_ROOT) return undefined;
    const names = new Set(Object.keys(roots[0].components));
    return names.has(PREFAB_INSTANCE_COMPONENT) ? undefined : names;
}

function rootComponentsOfFile(fileSystem: ToolchainFileSystem, file: string, path: string): ReadonlySet<string> | undefined {
    try {
        return rootComponentsIn(fileSystem.readText(file), path);
    } catch {
        return undefined;
    }
}

export function prefabRootComponentsUnder(folder: string, fileSystem: ToolchainFileSystem): PrefabRootComponents {
    const read = new Map<string, ReadonlySet<string> | undefined>();
    return path => {
        if (!read.has(path)) read.set(path, rootComponentsOfFile(fileSystem, join(folder, path), path));
        return read.get(path);
    };
}
