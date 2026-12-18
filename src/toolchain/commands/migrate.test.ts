import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../engine/animation/spriteAnimationFile";
import {TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "../../engine/animation/textAnimationFile";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "../../engine/animation/easeCurveFile";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION} from "../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../../engine/rendering/2d/spritePatternFile";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import {CliError, EXIT_FAILURE, EXIT_SUCCESS, EXIT_USAGE} from "../cliArguments";
import {migrateCommand} from "./migrate";

const OLD_SCENE_VERSION = 1;
const EVICT_AFTER_FRAMES = 600;
const INDENT_SPACES = 2;
const CRLF = "\r\n";
const LF = "\n";
const SCENE_PATH = "scenes/main.scene.json";
const PREFAB_PATH = "prefabs/ship.prefab.json";
const ASSET_PATH = "assets/tuning.asset.json";
const GENERATED_SCENE_PATH = "generated/copy.scene.json";
const PATTERN_PATH = "sprites/ship.pattern.json";
const MISNAMED_PATTERN_PATH = "sprites/other.pattern.json";
const ANIMATION_PATH = "anim/coin.spriteanim.json";
const MISNAMED_ANIMATION_PATH = "anim/other.spriteanim.json";
const TEXT_ANIMATION_PATH = "anim/wave.textanim.json";
const MISNAMED_TEXT_ANIMATION_PATH = "anim/other.textanim.json";
const FRAME_SIZE = 8;
const FRAME_MS = 100;
const CURVE_PATH = "curves/hop.curve.json";
const GPU_MESH_PASS_SETTINGS = "GpuMeshPassSettings";
const MISNAMED_CURVE_PATH = "curves/other.curve.json";
const BLUEPRINT_PATH = "blueprints/mover.blueprint.json";
const MISNAMED_BLUEPRINT_PATH = "blueprints/other.blueprint.json";

let root = "";

function sceneJson(version: number, evictKey: string): object {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version,
        entities: [{id: 1, name: "settings", enabled: true, components: {GpuMeshPassSettings: {[evictKey]: EVICT_AFTER_FRAMES, sampleCount: "single"}}}],
    };
}

function formatted(value: object, lineBreak: string, end: string): string {
    return JSON.stringify(value, null, INDENT_SPACES).split(LF).join(lineBreak) + end;
}

function writeProjectFile(path: string, text: string): void {
    const target = join(root, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, text);
}

function readProjectFile(path: string): string {
    return readFileSync(join(root, path), "utf8");
}

async function failureOf(args: readonly string[], movedComponentTypeNames: readonly string[] = []): Promise<CliError> {
    try {
        await migrateCommand(args, movedComponentTypeNames);
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    throw new Error("expected jsengine migrate to fail");
}

const OLD_SCENE_TEXT = formatted(sceneJson(OLD_SCENE_VERSION, "evictUnusedMeshAfterFrames"), CRLF, "");
const MIGRATED_SCENE_TEXT = formatted(sceneJson(SCENE_DOCUMENT_VERSION, "evictUnusedAfterFrames"), CRLF, "");
const MOVED_TYPE_NAMES = [GPU_MESH_PASS_SETTINGS];
const MOVED_FIELDS = {evictUnusedAfterFrames: EVICT_AFTER_FRAMES, sampleCount: "single"};
const MOVED_SCENE_TEXT = formatted({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [], resources: {[GPU_MESH_PASS_SETTINGS]: MOVED_FIELDS}}, CRLF, "");
const SETTINGS_PREFAB_TEXT = formatted({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [{id: 1, name: "ship", enabled: true, components: {LocalPosition: {}, [GPU_MESH_PASS_SETTINGS]: MOVED_FIELDS}}],
}, LF, LF);
const MOVED_PREFAB_TEXT = formatted({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [{id: 1, name: "ship", enabled: true, components: {LocalPosition: {}}}],
    resources: {[GPU_MESH_PASS_SETTINGS]: MOVED_FIELDS},
}, LF, LF);
const CURRENT_PREFAB_TEXT =formatted({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []}, LF, LF);
const ASSET_TEXT = formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", fields: {}}, LF, LF);
const GENERATED_SCENE_TEXT = formatted(sceneJson(OLD_SCENE_VERSION, "evictUnusedMeshAfterFrames"), LF, "");
const PATTERN_TEXT = formatted({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows: ["#"], palette: [{char: "#", rgb: "#ffffff"}]}, LF, LF);
const ANIMATION_TEXT = formatted({
    format: SPRITE_ANIMATION_FILE_FORMAT,
    version: SPRITE_ANIMATION_FILE_VERSION,
    source: {sheet: "sprites/coin.png", frameWidth: FRAME_SIZE, frameHeight: FRAME_SIZE},
    clips: [{name: "spin", frames: [0, 1], frameMs: FRAME_MS, loop: "Loop"}],
}, LF, LF);
const TEXT_ANIMATION_TEXT = formatted({
    format: TEXT_ANIMATION_FILE_FORMAT,
    version: TEXT_ANIMATION_FILE_VERSION,
    frames: [["o/"], ["o|"]],
    clips: [{name: "wave", frames: [0, 1], frameMs: FRAME_MS, loop: "Loop"}],
}, LF, LF);

const CURVE_TEXT = formatted({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: [{time: 0, value: 0, inTangent: 1, outTangent: 1}]}, LF, LF);
const BLUEPRINT_TEXT = formatted({format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION, component: {name: "Mover"}, nodes: [{id: "tick", type: "event.tick"}]}, CRLF, LF);

describe("jsengine migrate", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "jsengine-migrate-"));
        writeProjectFile(PROJECT_MANIFEST_FILE, "{}");
        writeProjectFile(SCENE_PATH, OLD_SCENE_TEXT);
        writeProjectFile(PREFAB_PATH, CURRENT_PREFAB_TEXT);
        writeProjectFile(ASSET_PATH, ASSET_TEXT);
        writeProjectFile(GENERATED_SCENE_PATH, GENERATED_SCENE_TEXT);
        writeProjectFile(PATTERN_PATH, PATTERN_TEXT);
    });

    afterEach(() => {
        rmSync(root, {recursive: true, force: true});
    });

    test("--check fails listing the older documents and writes nothing", async () => {
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details.length).toBe(1);
        expect(failure.details[0].endsWith(`${SCENE_PATH} (version ${OLD_SCENE_VERSION} -> ${SCENE_DOCUMENT_VERSION})`)).toBe(true);
        expect(readProjectFile(SCENE_PATH)).toBe(OLD_SCENE_TEXT);
    });

    test("rewrites older documents in the writer's format, keeping line breaks, and leaves current ones alone", async () => {
        expect(await migrateCommand(["--project", root], [])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(SCENE_PATH)).toBe(MIGRATED_SCENE_TEXT);
        expect(readProjectFile(PREFAB_PATH)).toBe(CURRENT_PREFAB_TEXT);
        expect(readProjectFile(ASSET_PATH)).toBe(ASSET_TEXT);
        expect(readProjectFile(GENERATED_SCENE_PATH)).toBe(GENERATED_SCENE_TEXT);
        expect(readProjectFile(PATTERN_PATH)).toBe(PATTERN_TEXT);
        expect(await migrateCommand(["--project", root, "--check"], [])).toBe(EXIT_SUCCESS);
    });

    test("a current scene or prefab whose components moved to resources is rewritten without a version change", async () => {
        writeProjectFile(SCENE_PATH, MIGRATED_SCENE_TEXT);
        writeProjectFile(PREFAB_PATH, SETTINGS_PREFAB_TEXT);
        expect(await migrateCommand(["--project", root], [])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(PREFAB_PATH)).toBe(SETTINGS_PREFAB_TEXT);
        const failure = await failureOf(["--project", root, "--check"], MOVED_TYPE_NAMES);
        expect(failure.details.length).toBe(2);
        expect(failure.details[0].endsWith(`${PREFAB_PATH} (version ${SCENE_DOCUMENT_VERSION}, components moved to resources)`)).toBe(true);
        expect(await migrateCommand(["--project", root], MOVED_TYPE_NAMES)).toBe(EXIT_SUCCESS);
        expect(readProjectFile(SCENE_PATH)).toBe(MOVED_SCENE_TEXT);
        expect(readProjectFile(PREFAB_PATH)).toBe(MOVED_PREFAB_TEXT);
        expect(await migrateCommand(["--project", root, "--check"], MOVED_TYPE_NAMES)).toBe(EXIT_SUCCESS);
    });

    test("sprite pattern files are checked too, and one it cannot read fails the run naming the file", async () => {
        writeProjectFile(PATTERN_PATH, formatted({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION + 1, rows: [], palette: []}, LF, LF));
        writeProjectFile(MISNAMED_PATTERN_PATH, formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION}, LF, LF));
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([
            `Sprite pattern "${MISNAMED_PATTERN_PATH}": format must be "${SPRITE_PATTERN_FILE_FORMAT}", got "${DATA_ASSET_FORMAT}"`,
            `Sprite pattern "${PATTERN_PATH}": version ${SPRITE_PATTERN_FILE_VERSION + 1} is newer than the supported version ${SPRITE_PATTERN_FILE_VERSION}`,
        ]);
    });

    test("sprite animation files are checked too: a current one needs no migration and one it cannot read fails the run naming the file", async () => {
        writeProjectFile(ANIMATION_PATH, ANIMATION_TEXT);
        expect(await migrateCommand(["--project", root])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(ANIMATION_PATH)).toBe(ANIMATION_TEXT);
        writeProjectFile(MISNAMED_ANIMATION_PATH, formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION}, LF, LF));
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([`Sprite animation "${MISNAMED_ANIMATION_PATH}": format must be "${SPRITE_ANIMATION_FILE_FORMAT}", got "${DATA_ASSET_FORMAT}"`]);
    });

    test("text animation files are checked too: a current one needs no migration and one it cannot read fails the run naming the file", async () => {
        writeProjectFile(TEXT_ANIMATION_PATH, TEXT_ANIMATION_TEXT);
        expect(await migrateCommand(["--project", root])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(TEXT_ANIMATION_PATH)).toBe(TEXT_ANIMATION_TEXT);
        writeProjectFile(MISNAMED_TEXT_ANIMATION_PATH, formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION}, LF, LF));
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([`Text animation "${MISNAMED_TEXT_ANIMATION_PATH}": format must be "${TEXT_ANIMATION_FILE_FORMAT}", got "${DATA_ASSET_FORMAT}"`]);
    });

    test("ease curve files are checked too: a current one is left alone, one it cannot read fails the run naming the file", async () => {
        writeProjectFile(CURVE_PATH, CURVE_TEXT);
        expect(await migrateCommand(["--project", root])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(CURVE_PATH)).toBe(CURVE_TEXT);
        expect(await migrateCommand(["--project", root, "--check"])).toBe(EXIT_SUCCESS);
        writeProjectFile(CURVE_PATH, formatted({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION + 1, keys: []}, LF, LF));
        writeProjectFile(MISNAMED_CURVE_PATH, formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION}, LF, LF));
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([
            `Ease curve "${CURVE_PATH}": version ${EASE_CURVE_FILE_VERSION + 1} is newer than the supported version ${EASE_CURVE_FILE_VERSION}`,
            `Ease curve "${MISNAMED_CURVE_PATH}": format must be "${EASE_CURVE_FILE_FORMAT}", got "${DATA_ASSET_FORMAT}"`,
        ]);
    });

    test("blueprint files are checked too: a current one is left alone, one it cannot read fails the run naming the file", async () => {
        writeProjectFile(BLUEPRINT_PATH, BLUEPRINT_TEXT);
        expect(await migrateCommand(["--project", root])).toBe(EXIT_SUCCESS);
        expect(readProjectFile(BLUEPRINT_PATH)).toBe(BLUEPRINT_TEXT);
        expect(await migrateCommand(["--project", root, "--check"])).toBe(EXIT_SUCCESS);
        writeProjectFile(BLUEPRINT_PATH, formatted({format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION + 1}, LF, LF));
        writeProjectFile(MISNAMED_BLUEPRINT_PATH, formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION}, LF, LF));
        const failure = await failureOf(["--project", root, "--check"]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([
            `Blueprint "${BLUEPRINT_PATH}": version ${BLUEPRINT_FILE_VERSION + 1} is newer than the supported version ${BLUEPRINT_FILE_VERSION}`,
            `Blueprint "${MISNAMED_BLUEPRINT_PATH}": format must be "${BLUEPRINT_FILE_FORMAT}", got "${DATA_ASSET_FORMAT}"`,
        ]);
    });

    test("a document it cannot migrate fails the run before anything is written", async () => {
        const newer = formatted({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION + 1, type: "Tuning", fields: {}}, LF, LF);
        writeProjectFile(ASSET_PATH, newer);
        const failure = await failureOf(["--project", root]);
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.details).toEqual([`Data asset "${ASSET_PATH}": version ${DATA_ASSET_VERSION + 1} is newer than the supported version ${DATA_ASSET_VERSION}`]);
        expect(readProjectFile(SCENE_PATH)).toBe(OLD_SCENE_TEXT);
    });

    test("a folder without a project manifest is a usage error", async () => {
        rmSync(join(root, PROJECT_MANIFEST_FILE));
        expect((await failureOf(["--project", root])).exitCode).toBe(EXIT_USAGE);
    });
});
