import type {StructFieldType} from "./fieldSchema";
import type {FieldDecodeContext, FieldEncodeContext} from "./fieldValueCodec";
import type {FileSource} from "../platform/platform";
import type {SceneAssetLoader} from "./sceneAssets";
import type {SceneAssetReference} from "./sceneAssetReferences";
import type {SceneJsonObject} from "./sceneDocument";

export {MESH_ASSET_TYPE_NAME, PREFAB_ASSET_TYPE_NAME, PREFAB_FILE_SUFFIX, SHADER_ASSET_TYPE_NAME, SPRITE_IMAGE_ASSET_TYPE_NAME} from "./fieldSchema";
export {SPRITE_IMAGE_ASSET_TYPE} from "../rendering/2d/spriteImageAssetType";
export {MESH_ASSET_TYPE} from "../rendering/3d/meshAssetType";
export {SHADER_ASSET_TYPE} from "../rendering/shaderAssetType";
export {PREFAB_ASSET_TYPE} from "./prefabAssetType";

export interface InlineAssetCodec<A> {
    readonly expectation: string;

    editableStruct?(): StructFieldType;

    matches(json: SceneJsonObject): boolean;

    encode(value: A, context: FieldEncodeContext, path: string): SceneJsonObject;

    decode(json: SceneJsonObject, context: FieldDecodeContext, path: string): A;
}

export interface AssetType<A = unknown> {
    readonly name: string;
    readonly valueName: string;
    readonly fileSuffixes: readonly string[];
    readonly builtInPaths?: readonly string[];
    readonly inline?: InlineAssetCodec<A>;

    preloadsByDefault?(path: string, files: FileSource): boolean;

    sidecarFiles?(path: string): readonly string[];

    isAsset(value: unknown): value is A;

    load(path: string, loader: SceneAssetLoader): A;

    pathOf(value: A): string | undefined;

    referencedAssets?(path: string, files: FileSource): readonly SceneAssetReference[];
}
