export const BUILT_IN_ASSET_SCHEME = "builtin:";

export function builtInAssetPath(name: string): string {
    return BUILT_IN_ASSET_SCHEME + name;
}

export function isBuiltInAssetPath(path: string): boolean {
    return path.startsWith(BUILT_IN_ASSET_SCHEME);
}

export const UNIT_CUBE_MESH_PATH = builtInAssetPath("cube");
export const BUILT_IN_MESH_PATHS: readonly string[] = [UNIT_CUBE_MESH_PATH];
