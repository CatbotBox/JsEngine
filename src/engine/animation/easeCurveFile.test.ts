import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {MemoryFileSource} from "../testing/memoryPlatform";
import type {FieldDecodeContext, FieldEncodeContext} from "../scene/fieldValueCodec";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {EaseCurve} from "./easeCurve";
import {EASE_CURVE_ASSET_TYPE, EASE_CURVE_ASSET_TYPE_NAME} from "./easeCurveAssetType";
import {
    EASE_CURVE_FILE_FORMAT,
    EASE_CURVE_FILE_SUFFIX,
    EASE_CURVE_FILE_VERSION,
    easeCurveFileJson,
    easeCurveFileText,
    isEaseCurveFile,
    parseEaseCurveFile,
} from "./easeCurveFile";

const CURVE_PATH = "curves/hop.curve.json";
const FIELD_PATH = "entities[0].components.TweenPositionCurve.curve";
const NEWER_VERSION = EASE_CURVE_FILE_VERSION + 1;
const HOP_KEYS = [{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 0.5, value: 1, inTangent: 0, outTangent: 0}, {time: 1, value: 0, inTangent: -2, outTangent: 0}];
const LINEAR_KEYS = [{time: 0, value: 0, inTangent: 1, outTangent: 1}, {time: 1, value: 1, inTangent: 1, outTangent: 1}];

function curveFile(fields: object): string {
    return JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, ...fields});
}

const HOP_FILE_TEXT = curveFile({keys: HOP_KEYS});

const ENCODE_CONTEXT: FieldEncodeContext = {
    sceneIdOf: () => undefined,
    reportDanglingEntity: () => undefined,
    reportUnsavedAsset: () => undefined,
};

const DECODE_CONTEXT: FieldDecodeContext = {
    entityOf: () => undefined,
    reportDanglingEntity: () => undefined,
};

describe("ease curve files", () => {
    test("a jsengine-ease-curve document gives its keys", () => {
        const curve = parseEaseCurveFile(HOP_FILE_TEXT, CURVE_PATH);
        expect(curve.keys).toEqual(HOP_KEYS);
        expect(curve.sourcePath).toBe(CURVE_PATH);
        expect(curve.evaluate(0.5)).toBe(1);
    });

    test("a curve written as a file reads back to the same keys", () => {
        const text = easeCurveFileText(easeCurveFileJson(new EaseCurve(HOP_KEYS)));
        expect(text.endsWith("\n")).toBe(true);
        expect(JSON.parse(text)).toEqual({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: HOP_KEYS});
        expect(parseEaseCurveFile(text, CURVE_PATH).keys).toEqual(HOP_KEYS);
    });

    test("isEaseCurveFile matches the suffix in any case", () => {
        expect([isEaseCurveFile(CURVE_PATH), isEaseCurveFile("curves/HOP.CURVE.JSON"), isEaseCurveFile("curves/hop.json"), isEaseCurveFile("hop.pattern.json")]).toEqual([true, true, false, false]);
        expect(EASE_CURVE_ASSET_TYPE.fileSuffixes).toEqual([EASE_CURVE_FILE_SUFFIX]);
    });

    test("a malformed curve file throws naming the file and the key at fault", () => {
        const label = `Ease curve "${CURVE_PATH}"`;
        const failure = (source: unknown) => () => parseEaseCurveFile(source, CURVE_PATH);
        expect(failure("{")).toThrow(`${label} is not valid JSON`);
        expect(failure("[]")).toThrow(`${label}: the document must be an object, got []`);
        expect(failure(JSON.stringify({format: "jsengine-sprite-pattern", version: 1}))).toThrow(`${label}: format must be "${EASE_CURVE_FILE_FORMAT}", got "jsengine-sprite-pattern"`);
        expect(failure(JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: "1"}))).toThrow(`${label}: version must be a whole number, got "1"`);
        expect(failure(JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: NEWER_VERSION, keys: HOP_KEYS})))
            .toThrow(`${label}: version ${NEWER_VERSION} is newer than the supported version ${EASE_CURVE_FILE_VERSION}`);
        expect(failure(curveFile({}))).toThrow(`${label}: keys must be an array of keys, got nothing`);
        expect(failure(curveFile({keys: []}))).toThrow(`${label}: keys must be at least one key, got []`);
        expect(failure(curveFile({keys: [5]}))).toThrow(`${label}: keys[0] must be an object with "time", "value", "inTangent" and "outTangent", got 5`);
        expect(failure(curveFile({keys: [{time: 0, value: "1", inTangent: 0, outTangent: 0}]}))).toThrow(`${label}: keys[0].value must be a finite number, got "1"`);
        expect(failure(curveFile({keys: [{time: 0, value: 0, inTangent: 0}]}))).toThrow(`${label}: keys[0].outTangent must be a finite number, got nothing`);
        expect(failure(curveFile({keys: [HOP_KEYS[1], HOP_KEYS[0]]}))).toThrow(`${label}: keys[1].time must be a time greater than keys[0].time (0.5), got 0`);
    });
});

describe("the easeCurve asset type", () => {
    test("an inline curve encodes to its keys and decodes back to an equal curve without a path", () => {
        const inline = EASE_CURVE_ASSET_TYPE.inline!;
        const json = inline.encode(new EaseCurve(HOP_KEYS), ENCODE_CONTEXT, FIELD_PATH);
        expect(json).toEqual({keys: HOP_KEYS});
        expect([inline.matches(json), inline.matches({path: CURVE_PATH}), inline.matches({keys: {}})]).toEqual([true, false, false]);
        const decoded = inline.decode(json, DECODE_CONTEXT, FIELD_PATH);
        expect([decoded.keys, decoded.sourcePath, EASE_CURVE_ASSET_TYPE.pathOf(decoded)]).toEqual([HOP_KEYS, undefined, undefined]);
        expect(() => inline.decode({keys: [HOP_KEYS[1], HOP_KEYS[0]]}, DECODE_CONTEXT, FIELD_PATH))
            .toThrow(`Scene field ${FIELD_PATH}.keys[1].time: expected a time greater than keys[0].time (0.5), got 0`);
    });

    test("the inline form is editable as a list of key structs", () => {
        const struct = EASE_CURVE_ASSET_TYPE.inline!.editableStruct!();
        expect(struct.fields.map(field => [field.key, field.kind])).toEqual([["keys", "list"]]);
    });

    test("a curve file loads through the scene asset loader once per path, remembers its path and saves back as that path", () => {
        const platform = new MemoryPlatform({files: {[CURVE_PATH]: HOP_FILE_TEXT}});
        const loader = platformSceneAssetLoader({files: platform.files, inflate: platform.inflate});
        const curve = EASE_CURVE_ASSET_TYPE.load(CURVE_PATH, loader);
        expect([curve.sourcePath, curve.keys]).toEqual([CURVE_PATH, HOP_KEYS]);
        expect(EASE_CURVE_ASSET_TYPE.isAsset(curve)).toBe(true);
        (platform.files as MemoryFileSource).set(CURVE_PATH, curveFile({keys: LINEAR_KEYS}));
        expect(EASE_CURVE_ASSET_TYPE.load(CURVE_PATH, loader)).toBe(curve);
        const fresh = EASE_CURVE_ASSET_TYPE.load(CURVE_PATH, platformSceneAssetLoader({files: platform.files, inflate: platform.inflate}));
        expect(fresh.keys).toEqual(LINEAR_KEYS);
        expect(EASE_CURVE_ASSET_TYPE.pathOf(curve)).toBe(CURVE_PATH);
        expect(EASE_CURVE_ASSET_TYPE.name).toBe(EASE_CURVE_ASSET_TYPE_NAME);
    });
});
