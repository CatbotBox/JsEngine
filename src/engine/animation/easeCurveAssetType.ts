import type {AssetType} from "../scene/assetTypes";
import {fieldValueError} from "../scene/fieldValueError";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import type {SceneJsonObject} from "../scene/sceneDocument";
import type {SchemaEntry} from "../scene/schemaEntries";
import {EaseCurve} from "./easeCurve";
import {decodeEaseCurveKeysJson, EASE_CURVE_FILE_SUFFIX, EASE_CURVE_TYPE_NAME, easeCurveFieldType, encodeEaseCurveJson, isEaseCurveJson, parseEaseCurveFile} from "./easeCurveFile";

export const EASE_CURVE_ASSET_TYPE_NAME = "easeCurve";

const EASE_CURVE_FILE_SUFFIXES: readonly string[] = [EASE_CURVE_FILE_SUFFIX];

function decodeInlineEaseCurve(json: SceneJsonObject, path: string): EaseCurve {
    return new EaseCurve(decodeEaseCurveKeysJson(json, (key, expectation, actual) => fieldValueError(`${path}.${key}`, expectation, actual)));
}

function loadEaseCurveFile(path: string, loader: SceneAssetLoader): EaseCurve {
    return loader.loadCached(EASE_CURVE_ASSET_TYPE_NAME, path, () => parseEaseCurveFile(loader.loadText(path), path));
}

export const EASE_CURVE_ASSET_TYPE: AssetType<EaseCurve> = {
    name: EASE_CURVE_ASSET_TYPE_NAME,
    valueName: EASE_CURVE_TYPE_NAME,
    fileSuffixes: EASE_CURVE_FILE_SUFFIXES,
    inline: {
        expectation: `{"keys"}`,
        editableStruct: easeCurveFieldType,
        matches: isEaseCurveJson,
        encode: encodeEaseCurveJson,
        decode: (json, _context, path) => decodeInlineEaseCurve(json, path),
    },
    isAsset: (value): value is EaseCurve => value instanceof EaseCurve,
    load: loadEaseCurveFile,
    pathOf: curve => curve.sourcePath,
};

export const EASE_CURVE_ASSET_TYPE_ENTRY: SchemaEntry = {kind: "assetType", type: EASE_CURVE_ASSET_TYPE as AssetType};
