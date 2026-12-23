import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {GameRuntime} from "../launch/runtimeCommands";
import {serverCommandFor} from "../launch/serverLaunch";
import {terminalCommandFor} from "../launch/terminalLaunch";
import {usageErrorOf} from "../testing/cliFailures";
import {runCommand} from "./run";

const FIXTURE_PREFIX = join(tmpdir(), "jsengine-run-");
const JOIN_URL = "ws://localhost:7777";
const TERMINAL_ENTRY = "generated/main.terminal.ts";
const SERVER_ENTRY = "main.server.ts";

let folder = "";

function writeManifest(manifest: object): void {
    writeFileSync(join(folder, PROJECT_MANIFEST_FILE), JSON.stringify(manifest));
}

beforeEach(() => {
    folder = mkdtempSync(FIXTURE_PREFIX);
});

afterEach(() => {
    rmSync(folder, {recursive: true, force: true});
});

describe("jsengine run --target server", () => {
    test("--port belongs to the server target, and the render-target options do not", async () => {
        writeManifest({name: "Online", targets: {terminal: {}, server: {}}});
        expect(await usageErrorOf(runCommand(["--target", "terminal", "--project", folder, "--port", "0"]))).toBe("--port applies to --target server only; drop it");
        expect(await usageErrorOf(runCommand(["--target", "server", "--project", folder, "--backend", "cells"]))).toBe("--backend applies to --target web, window or terminal only; drop it");
        expect(await usageErrorOf(runCommand(["--target", "server", "--project", folder, "--watch"]))).toBe("--watch applies to --target terminal only; drop it");
        expect(await usageErrorOf(runCommand(["--target", "web", "--project", folder, "--node"]))).toBe("--node applies to --target terminal or server only; drop it");
        expect(await usageErrorOf(runCommand(["--target", "server", "--project", folder, "--no-build"]))).toBe("--no-build applies to --target web or window only; drop it");
        expect(await usageErrorOf(runCommand(["--target", "server", "--project", folder, "--smoke"]))).toBe("--smoke applies to --target window only; drop it");
    });

    test("--port takes a whole number from 0 to 65535", async () => {
        writeManifest({name: "Online", targets: {server: {}}});
        for (const port of ["-1", "65536", "80.5", "http"]) {
            expect(await usageErrorOf(runCommand(["--target", "server", "--project", folder, "--port", port]))).toBe(`--port must be a whole number from 0 (any free port) to 65535; got "${port}"`);
        }
    });

    test("the server main gets --port after its entry, under bun and node", () => {
        expect(serverCommandFor(SERVER_ENTRY, {runtime: GameRuntime.Bun, port: 0})).toEqual([process.execPath, SERVER_ENTRY, "--port", "0"]);
        expect(serverCommandFor(SERVER_ENTRY, {runtime: GameRuntime.Node})).toEqual(["node", "-r", "ts-node/register/transpile-only", SERVER_ENTRY]);
    });

    test("a project whose manifest does not declare the server target is refused with the fix", async () => {
        writeManifest({name: "Offline"});
        const withoutTargets = await usageErrorOf(runCommand(["--target", "server", "--project", folder]));
        expect(withoutTargets.includes(`does not declare the server target; add "targets": {"web": {}, "window": {}, "terminal": {}, "server": {}}`)).toBe(true);
        writeManifest({name: "Offline", targets: {web: {}}});
        const withTargets = await usageErrorOf(runCommand(["--target", "server", "--project", folder]));
        expect(withTargets.includes(`does not declare the server target; add "server": {} under "targets"`)).toBe(true);
    });
});

describe("jsengine run --join", () => {
    test("--join belongs to the terminal target", async () => {
        writeManifest({name: "Online", targets: {web: {}, window: {}, terminal: {}, server: {}}});
        for (const target of ["web", "window", "server"]) {
            expect(await usageErrorOf(runCommand(["--target", target, "--project", folder, "--join", JOIN_URL]))).toBe("--join applies to --target terminal only; drop it");
        }
    });

    test("--join takes a ws:// or wss:// URL", async () => {
        writeManifest({name: "Online", targets: {terminal: {}}});
        const error = await usageErrorOf(runCommand(["--target", "terminal", "--project", folder, "--join=http://localhost:7777"]));
        expect(error.startsWith(`cannot join "http://localhost:7777"`)).toBe(true);
    });

    test("the terminal main gets --join after its entry, under bun, bun --watch and node", () => {
        const runtime = process.execPath;
        expect(terminalCommandFor(TERMINAL_ENTRY, {runtime: GameRuntime.Bun, watch: false, joinUrl: JOIN_URL})).toEqual([runtime, TERMINAL_ENTRY, "--join", JOIN_URL]);
        expect(terminalCommandFor(TERMINAL_ENTRY, {runtime: GameRuntime.Bun, watch: true, joinUrl: JOIN_URL})).toEqual([runtime, "--watch", TERMINAL_ENTRY, "--join", JOIN_URL]);
        expect(terminalCommandFor(TERMINAL_ENTRY, {runtime: GameRuntime.Node, watch: false, joinUrl: JOIN_URL}).slice(-3)).toEqual([TERMINAL_ENTRY, "--join", JOIN_URL]);
        expect(terminalCommandFor(TERMINAL_ENTRY, {runtime: GameRuntime.Bun, watch: false})).toEqual([runtime, TERMINAL_ENTRY]);
    });
});
