import type {AssetType} from "../scene/assetTypes";
import {resolveTextAnimation, TextAnimation} from "./textAnimation";
import {parseTextAnimationFile, TEXT_ANIMATION_FILE_SUFFIX} from "./textAnimationFile";

export const TEXT_ANIMATION_ASSET_TYPE_NAME = "textAnimation";

export const TEXT_ANIMATION_ASSET_TYPE: AssetType<TextAnimation> = {
    name: TEXT_ANIMATION_ASSET_TYPE_NAME,
    valueName: "TextAnimation",
    fileSuffixes: [TEXT_ANIMATION_FILE_SUFFIX],
    isAsset: (value): value is TextAnimation => value instanceof TextAnimation,
    load: (path, loader) => loader.loadCached(TEXT_ANIMATION_ASSET_TYPE_NAME, path, () => resolveTextAnimation(parseTextAnimationFile(loader.loadText(path), path), path)),
    pathOf: animation => animation.sourcePath,
};
