import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {parseDataAssetDocument} from "../../engine/scene/dataAssetDocument";
import {parseSceneDocument} from "../../engine/scene/sceneDocument";
import {NEW_PROJECT_TEMPLATES, STARTER_SCENE_FILE} from "../../editor/project/newProjectTemplates";
import {CliError, EXIT_FAILURE, EXIT_USAGE} from "../cliArguments";
import {writeNewProject} from "../newProject/newProjectFolder";
import {STARTER_INPUT_MAP_FILE} from "../newProject/starterInputMaps";
import {GIT_IGNORE_FILE, starterProjectFiles} from "../newProject/starterProjectFiles";
import {STARTER_CUBE_NAME, STARTER_PLAYER_NAME} from "../newProject/starterScenes";
import {QUIT_SCRIPT_FILE} from "../newProject/starterQuitScript";
import {newCommand} from "./new";

const FIXTURE_PREFIX = join(tmpdir(), "jsengine-new-");
const PLAYER_SCRIPT = "scripts/playerMovement.ts";
const SPIN_SCRIPT = "scripts/spin.ts";
const QUIT_ACTION = "quit";
const MOVEMENT_ACTIONS = ["moveUp", "moveDown", "moveLeft", "moveRight", QUIT_ACTION];

let root = "";

function filesOf(template: typeof NEW_PROJECT_TEMPLATES[number]): Map<string, string> {
    return new Map(starterProjectFiles("Game", template).map(file => [file.path, file.contents]));
}

function actionNames(inputMapText: string | undefined): string[] {
    const inputMap = parseDataAssetDocument(JSON.parse(inputMapText ?? ""));
    expect(inputMap.type).toBe(INPUT_MAP_RESOURCE_NAME);
    return (inputMap.fields.actions as {name: string}[]).map(action => action.name);
}

function entityNames(sceneText: string | undefined): (string | null)[] {
    return parseSceneDocument(JSON.parse(sceneText ?? "")).entities.map(entity => entity.name);
}

async function cliErrorOf(args: readonly string[]): Promise<CliError> {
    try {
        await newCommand(args);
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    throw new Error(`jsengine new ${args.join(" ")} did not fail`);
}

describe("starter project files", () => {
    test("every template's manifest is valid, names the project and starts the starter scene, which exists", () => {
        for (const template of NEW_PROJECT_TEMPLATES) {
            const files = filesOf(template);
            const validation = validateProjectManifest(files.get(PROJECT_MANIFEST_FILE), path => files.has(path));
            expect(validation.ok && validation.manifest.name === "Game" && validation.manifest.startScene === STARTER_SCENE_FILE).toBe(true);
            expect(files.has(STARTER_SCENE_FILE) && files.has(GIT_IGNORE_FILE)).toBe(true);
        }
    });

    test("empty holds a scene with just a camera and a quit script on its input map; 2D adds a player sprite, movement and its script; 3D a light, a cube and its script", () => {
        const empty = filesOf("empty");
        expect([...empty.keys()].sort()).toEqual([GIT_IGNORE_FILE, PROJECT_MANIFEST_FILE, QUIT_SCRIPT_FILE, STARTER_INPUT_MAP_FILE, STARTER_SCENE_FILE].sort());
        expect(entityNames(empty.get(STARTER_SCENE_FILE))).toEqual(["Camera"]);
        expect(actionNames(empty.get(STARTER_INPUT_MAP_FILE))).toEqual([QUIT_ACTION]);
        expect(empty.get(QUIT_SCRIPT_FILE)?.includes("this._actions.quit")).toBe(true);
        const twoD = filesOf("2d");
        expect(entityNames(twoD.get(STARTER_SCENE_FILE))).toEqual(["Camera", STARTER_PLAYER_NAME]);
        expect(twoD.get(PLAYER_SCRIPT)?.includes("export class PlayerMovementSystem extends System {")).toBe(true);
        expect(actionNames(twoD.get(STARTER_INPUT_MAP_FILE))).toEqual(MOVEMENT_ACTIONS);
        const threeD = filesOf("3d");
        expect(entityNames(threeD.get(STARTER_SCENE_FILE))).toEqual(["Camera", "Directional Light", STARTER_CUBE_NAME]);
        expect(threeD.get(SPIN_SCRIPT)?.includes("export class SpinSystem extends System {")).toBe(true);
    });

    test("every entity has a position and a world transform, as the editor gives the entities it creates", () => {
        for (const template of NEW_PROJECT_TEMPLATES) {
            const entities = parseSceneDocument(JSON.parse(filesOf(template).get(STARTER_SCENE_FILE) ?? "")).entities;
            expect(entities.every(entity => "LocalPosition" in entity.components && "LocalToWorld" in entity.components)).toBe(true);
        }
    });
});

describe("jsengine new", () => {
    beforeEach(() => {
        root = mkdtempSync(FIXTURE_PREFIX);
    });

    afterEach(() => {
        rmSync(root, {recursive: true, force: true});
    });

    test("refuses a folder that is not empty, says what it holds, and writes nothing", async () => {
        writeFileSync(join(root, "notes.txt"), "keep");
        const error = await cliErrorOf([root, "--template", "2d"]);
        expect(error.exitCode).toBe(EXIT_FAILURE);
        expect(error.message.includes("is not empty (it holds notes.txt); a new project needs an empty folder: pick an empty folder or a new folder name")).toBe(true);
        expect(readdirSync(root)).toEqual(["notes.txt"]);
    });

    test("points at Open for a folder that is already a project", async () => {
        writeFileSync(join(root, PROJECT_MANIFEST_FILE), "{}");
        expect((await cliErrorOf([root])).message.includes("it is already a project, so open it instead")).toBe(true);
    });

    test("needs one folder, a known template and a non-empty name", async () => {
        expect((await cliErrorOf([])).message).toBe("jsengine new needs the new project's folder, e.g. jsengine new my-game");
        expect((await cliErrorOf([join(root, "a"), join(root, "b")])).exitCode).toBe(EXIT_USAGE);
        expect((await cliErrorOf([join(root, "game"), "--template", "4d"])).message).toBe(`--template must be one of empty, 2d, 3d; got "4d"`);
        const blank = await cliErrorOf([join(root, "game"), "--name", "  "]);
        expect(blank.exitCode).toBe(EXIT_USAGE);
        expect(blank.message.includes(`${PROJECT_MANIFEST_FILE} must have a non-empty "name"`)).toBe(true);
        expect(existsSync(join(root, "game"))).toBe(false);
    });

    test("refuses a path that is a file", () => {
        const file = join(root, "taken");
        writeFileSync(file, "");
        expect(() => writeNewProject({folder: file, name: "Game", template: "empty"})).toThrow("is a file, not a folder");
    });

    test("writes the starter files into a folder it makes, the name trimmed", () => {
        const folder = join(root, "nested", "game");
        mkdirSync(join(root, "nested"));
        expect(writeNewProject({folder, name: "  My Game ", template: "3d"})).toEqual(starterProjectFiles("My Game", "3d").map(file => file.path));
        expect(JSON.parse(readFileSync(join(folder, PROJECT_MANIFEST_FILE), "utf8")).name).toBe("My Game");
    });
});
