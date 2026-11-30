import type {AssetType} from "../scene/assetTypes";
import {SPRITE_IMAGE_ASSET_TYPE_NAME} from "../scene/fieldSchema";
import {SPRITE_IMAGE_ASSET_TYPE} from "../rendering/2d/spriteImageAssetType";
import {resolveSpriteAnimation, SpriteAnimation} from "./spriteAnimation";
import {parseSpriteAnimationFile, SPRITE_ANIMATION_FILE_SUFFIX, spriteAnimationImagePaths} from "./spriteAnimationFile";

export const SPRITE_ANIMATION_ASSET_TYPE_NAME = "spriteAnimation";

export const SPRITE_ANIMATION_ASSET_TYPE: AssetType<SpriteAnimation> = {
    name: SPRITE_ANIMATION_ASSET_TYPE_NAME,
    valueName: "SpriteAnimation",
    fileSuffixes: [SPRITE_ANIMATION_FILE_SUFFIX],
    isAsset: (value): value is SpriteAnimation => value instanceof SpriteAnimation,
    load: (path, loader) => loader.loadCached(SPRITE_ANIMATION_ASSET_TYPE_NAME, path, () => resolveSpriteAnimation(
        parseSpriteAnimationFile(loader.loadText(path), path),
        imagePath => SPRITE_IMAGE_ASSET_TYPE.load(imagePath, loader),
        path,
    )),
    pathOf: animation => animation.sourcePath,
    referencedAssets: (path, files) => spriteAnimationImagePaths(parseSpriteAnimationFile(files.readText(path), path))
        .map(imagePath => ({kind: SPRITE_IMAGE_ASSET_TYPE_NAME, path: imagePath})),
};
