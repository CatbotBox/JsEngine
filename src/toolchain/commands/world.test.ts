import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {MAX_STEPS_PER_REQUEST} from "../../editor/editorProtocol";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {EXIT_FAILURE, EXIT_USAGE} from "../cliArguments";
import {liveComponentPathOf} from "../liveWorld/liveWorldFields";
import {liveWorldHostArguments, liveWorldHostOptionsOf} from "../liveWorld/liveWorldHostArguments";
import type {LiveWorldHostOptions} from "../liveWorld/liveWorldHost";
import {isLiveWorldAnswer, isLiveWorldCall} from "../liveWorld/liveWorldProtocol";
import {cliErrorOf, cliFailureOf} from "../testing/cliFailures";
import {stepCountOf, worldCommand} from "./world";

let projectFolder = "";

beforeEach(() => {
    projectFolder = mkdtempSync(join(tmpdir(), "worldCommand-"));
    writeFileSync(join(projectFolder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "World command fixture"}));
});

afterEach(() => {
    rmSync(projectFolder, {recursive: true, force: true});
});

describe("jsengine world arguments", () => {
    test("the operation comes first and must be known", async () => {
        expect((await cliFailureOf(worldCommand([]))).message).toBe("jsengine world needs an operation first; use one of start, status, stop, entities, get, set, step, play, pause, edit");
        expect((await cliFailureOf(worldCommand(["--project", projectFolder]))).exitCode).toBe(EXIT_USAGE);
        expect((await cliFailureOf(worldCommand(["explode"]))).message).toBe(`unknown world operation "explode"; use one of start, status, stop, entities, get, set, step, play, pause, edit`);
    });

    test("each operation takes its own number of arguments", async () => {
        expect((await cliFailureOf(worldCommand(["get", "--project", projectFolder]))).message).toBe("jsengine world get <entity> [Type[.key[.path]]] [--all]: missing 1 argument(s)");
        expect((await cliFailureOf(worldCommand(["set", "player", "LocalPosition.xyz", "--project", projectFolder]))).message).toBe("jsengine world set <entity> <Type.key[.path]> <value>: missing 1 argument(s)");
        expect((await cliFailureOf(worldCommand(["status", "extra", "--project", projectFolder]))).message).toBe(`jsengine world status: drop "extra"`);
        expect((await cliFailureOf(worldCommand(["step", "1", "2", "--project", projectFolder]))).message).toBe(`jsengine world step [count]: drop "2"`);
    });

    test("options apply to their operations only", async () => {
        expect((await cliFailureOf(worldCommand(["status", "--backend", "pixels", "--project", projectFolder]))).message).toBe("--backend applies to world start only; drop it");
        expect((await cliFailureOf(worldCommand(["step", "--scene", "a.scene.json", "--project", projectFolder]))).message).toBe("--scene applies to world start only; drop it");
        expect((await cliFailureOf(worldCommand(["get", "player", "LocalPosition.xyz", "--all", "--project", projectFolder]))).message).toBe("--all applies to world get <entity> [Type] only; drop it");
        expect((await cliFailureOf(worldCommand(["start", "--backend", "gpu", "--project", projectFolder]))).message).toBe(`--backend must be one of cells, pixels; got "gpu"`);
    });

    test("step counts are whole numbers within the protocol's limit", () => {
        expect([stepCountOf(undefined), stepCountOf("12"), stepCountOf(String(MAX_STEPS_PER_REQUEST))]).toEqual([1, 12, MAX_STEPS_PER_REQUEST]);
        for (const text of ["0", "-1", "1.5", "two", String(MAX_STEPS_PER_REQUEST + 1)]) {
            expect(cliErrorOf(() => stepCountOf(text)).message).toBe(`the step count must be a whole number from 1 to ${MAX_STEPS_PER_REQUEST}; got "${text}"`);
        }
    });

    test("component paths name a type, a field or a part of one", () => {
        expect(liveComponentPathOf("Sprite")).toEqual({typeName: "Sprite", keyOrNone: undefined, subPath: [], path: ["Sprite"]});
        expect(liveComponentPathOf("Sprite.image.rows.1")).toEqual({typeName: "Sprite", keyOrNone: "image", subPath: ["rows", 1], path: ["Sprite", "image", "rows", 1]});
        expect(cliErrorOf(() => liveComponentPathOf("Sprite.0")).message).toBe(`"Sprite.0" names no component or field; give Type or Type.key, e.g. LocalPosition.xyz`);
    });

    test("an operation on a project with no world says how to start one, without touching the project", async () => {
        const failure = await cliFailureOf(worldCommand(["entities", "--project", projectFolder]));
        expect(failure.exitCode).toBe(EXIT_FAILURE);
        expect(failure.message.startsWith("no world runs for ")).toBe(true);
        expect(failure.message.includes("; start one with jsengine world start --project ")).toBe(true);
        expect((await cliFailureOf(worldCommand(["step", "0", "--project", projectFolder]))).exitCode).toBe(EXIT_USAGE);
    });
});

describe("live world host arguments and calls", () => {
    test("host options survive the trip through the command line, paths with spaces and = included", () => {
        const options: LiveWorldHostOptions = {
            projectFolder: join(tmpdir(), "my games", "a=b"),
            backend: "pixels",
            scenePathOrNull: "scenes/level one.scene.json",
            statePath: join(tmpdir(), "worlds", "a.json"),
            startId: "abc123",
        };
        expect(liveWorldHostOptionsOf(liveWorldHostArguments(options))).toEqual(options);
        expect(liveWorldHostOptionsOf(liveWorldHostArguments({...options, scenePathOrNull: null}))).toEqual({...options, scenePathOrNull: null});
    });

    test("calls carry a valid editor request, a status or a stop; answers carry a result or an error", () => {
        expect([{kind: "editor", request: {op: "step", count: 3}}, {kind: "status"}, {kind: "stop"}].every(isLiveWorldCall)).toBe(true);
        expect([{kind: "editor", request: {op: "step", count: 0}}, {kind: "editor"}, {kind: "explode"}, null, []].some(isLiveWorldCall)).toBe(false);
        expect([{ok: true, result: null}, {ok: false, error: "no"}].every(isLiveWorldAnswer)).toBe(true);
        expect([{ok: true}, {ok: false}, {ok: "yes", result: 1}].some(isLiveWorldAnswer)).toBe(false);
    });
});
