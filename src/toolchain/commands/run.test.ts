import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CliError, EXIT_USAGE} from "../cliArguments";
import {runCommand} from "./run";

const FIXTURE_PREFIX = join(tmpdir(), "jsengine-run-");

let folder = "";

function writeManifest(manifest: object): void {
    writeFileSync(join(folder, PROJECT_MANIFEST_FILE), JSON.stringify(manifest));
}

async function usageErrorOf(args: readonly string[]): Promise<string> {
    try {
        await runCommand(args);
    } catch (error) {
        if (error instanceof CliError && error.exitCode === EXIT_USAGE) return error.message;
        throw error;
    }
    throw new Error(`jsengine run ${args.join(" ")} did not fail`);
}

describe("jsengine run --target server", () => {
    beforeEach(() => {
        folder = mkdtempSync(FIXTURE_PREFIX);
    });

    afterEach(() => {
        rmSync(folder, {recursive: true, force: true});
    });

    test("--port belongs to the server target, and the render-target options do not", async () => {
        writeManifest({name: "Online", targets: {terminal: {}, server: {}}});
        expect(await usageErrorOf(["--target", "terminal", "--project", folder, "--port", "0"])).toBe("--port applies to --target server only; drop it");
        expect(await usageErrorOf(["--target", "server", "--project", folder, "--backend", "cells"])).toBe("--backend applies to --target web, window or terminal only; drop it");
        expect(await usageErrorOf(["--target", "server", "--project", folder, "--node"])).toBe("--node applies to --target terminal only; drop it");
        expect(await usageErrorOf(["--target", "server", "--project", folder, "--no-build"])).toBe("--no-build applies to --target web or window only; drop it");
        expect(await usageErrorOf(["--target", "server", "--project", folder, "--smoke"])).toBe("--smoke applies to --target window only; drop it");
    });

    test("--port takes a whole number from 0 to 65535", async () => {
        writeManifest({name: "Online", targets: {server: {}}});
        for (const port of ["-1", "65536", "80.5", "http"]) {
            expect(await usageErrorOf(["--target", "server", "--project", folder, "--port", port])).toBe(`--port must be a whole number from 0 (any free port) to 65535; got "${port}"`);
        }
    });

    test("a project whose manifest does not declare the server target is refused with the fix", async () => {
        writeManifest({name: "Offline"});
        const withoutTargets = await usageErrorOf(["--target", "server", "--project", folder]);
        expect(withoutTargets.includes(`does not declare the server target; add "targets": {"web": {}, "window": {}, "terminal": {}, "server": {}}`)).toBe(true);
        writeManifest({name: "Offline", targets: {web: {}}});
        const withTargets = await usageErrorOf(["--target", "server", "--project", folder]);
        expect(withTargets.includes(`does not declare the server target; add "server": {} under "targets"`)).toBe(true);
    });
});
