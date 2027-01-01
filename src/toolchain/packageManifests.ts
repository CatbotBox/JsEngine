import {readFileSync} from "fs";
import {join} from "path";
import {ENGINE_IMPORT_PREFIX} from "./projectLayout";

export interface EnginePackage {
    readonly name: string;
    readonly folder: string;
    readonly entryPoints: readonly string[];
}

export interface PackageManifest {
    readonly name: string;
    readonly workspaces?: readonly string[];
    readonly exports?: Readonly<Record<string, string>>;
    readonly dependencies?: Readonly<Record<string, string>>;
}

export const PACKAGE_MANIFEST_FILE = "package.json";
export const PACKAGE_ROOT_EXPORT = ".";

export function readPackageManifest(folder: string): PackageManifest {
    return JSON.parse(readFileSync(join(folder, PACKAGE_MANIFEST_FILE), "utf8")) as PackageManifest;
}

export function entryPointOfExport(packageName: string, subpath: string): string {
    return packageName.slice(ENGINE_IMPORT_PREFIX.length) + subpath.slice(PACKAGE_ROOT_EXPORT.length);
}

export function readEnginePackages(repoRoot: string): EnginePackage[] {
    return (readPackageManifest(repoRoot).workspaces ?? []).map(workspace => {
        const folder = join(repoRoot, workspace);
        const {name, exports} = readPackageManifest(folder);
        return {name, folder, entryPoints: Object.keys(exports ?? {}).map(subpath => entryPointOfExport(name, subpath))};
    });
}
