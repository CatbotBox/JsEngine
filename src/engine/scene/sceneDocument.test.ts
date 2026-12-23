import {describe, expect, test} from "../testing/harness";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, parseDataAssetDocument} from "./dataAssetDocument";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, versionedDocumentJson} from "./sceneDocument";

const LABEL = "Test document";
const FORMAT = "test-format";
const VERSION = 3;
const ASSET_PATH = "assets/tuning.asset.json";
const SCENE_PATH = "scenes/main.scene.json";

function read(source: unknown): unknown {
    return versionedDocumentJson(source, LABEL, FORMAT, VERSION);
}

describe("versioned documents", () => {
    test("a document at the supported version comes back untouched, and its text is parsed", () => {
        const document = {format: FORMAT, version: VERSION, name: "kept"};
        expect(read(document)).toBe(document);
        expect(read(JSON.stringify(document))).toEqual(document);
    });

    test("anything else throws naming the document and what is wrong", () => {
        expect(() => read("{")).toThrow(`${LABEL} is not valid JSON: `);
        expect(() => read([])).toThrow(`${LABEL}: the document must be an object, got []`);
        expect(() => read({format: "other"})).toThrow(`${LABEL}: format must be "${FORMAT}", got "other"`);
        expect(() => read({format: FORMAT, version: "3"})).toThrow(`${LABEL}: version must be a whole number, got "3"`);
        expect(() => read({format: FORMAT, version: VERSION + 1})).toThrow(`${LABEL}: version ${VERSION + 1} is newer than the supported version ${VERSION}`);
        expect(() => read({format: FORMAT, version: VERSION - 1})).toThrow(`${LABEL}: version ${VERSION - 1} is older than the supported version ${VERSION}`);
    });

    test("scene records need unique whole ids, and everything else in a record has a default", () => {
        const parsed = (...entities: readonly object[]) => parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities}).entities;
        expect(() => parsed({id: 1}, {id: 1})).toThrow("entities[1].id 1 repeats the id of entities[0]");
        expect(() => parsed({id: 0})).toThrow("entities[0].id must be a whole number >= 1");
        expect(parsed({id: 4})).toEqual([{id: 4, name: null, enabled: true, components: {}}]);
    });

    test("scene and data asset errors name the file", () => {
        expect(() => parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION - 1, entities: []}, SCENE_PATH))
            .toThrow(`Scene document "${SCENE_PATH}": version ${SCENE_DOCUMENT_VERSION - 1} is older than the supported version ${SCENE_DOCUMENT_VERSION}`);
        expect(() => parseDataAssetDocument({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION - 1, type: "Tuning"}, ASSET_PATH))
            .toThrow(`Data asset "${ASSET_PATH}": version ${DATA_ASSET_VERSION - 1} is older than the supported version ${DATA_ASSET_VERSION}`);
    });
});
