import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {dirname, join, relative, resolve} from "path";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {capturedConsole} from "../../src/engine/testing/consoleCapture";
import {runCli} from "../../src/toolchain/cli";
import {EXIT_FAILURE, EXIT_SUCCESS} from "../../src/toolchain/cliArguments";
import type {CommandResult} from "../../src/toolchain/commands/command";
import {GENERATED_GAME_FILE, GENERATED_SYSTEMS_FILE, TERMINAL_MAIN_FILE} from "../../src/toolchain/projectLayout";
import {expect, finishTest, skipFile, TestEnd} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "featureDetection-project-";
const GAME_FILE = "game.ts";
const GPU_FILE = "gpuUsage.ts";
const GPU_USE_LINE = 2;

function engineCoreFrom(folder: string): string {
    return relative(folder, join(ROOT, "src", "engine", "core")).replace(/\\/g, "/");
}

function gameSource(folder: string, guarded: boolean): string {
    const use = guarded ? "if (JSENGINE_HAS_GPU) console.log(gpuUsage());" : "console.log(gpuUsage());";
    return [
        `import {System} from "${engineCoreFrom(folder)}";`,
        `import {gpuUsage} from "./gpuUsage";`,
        ``,
        `export class GpuProbeSystem extends System {`,
        `    onUpdate(): void {`,
        `        ${use}`,
        `    }`,
        `}`,
        ``,
    ].join("\n");
}

function writeFixture(folder: string, guarded: boolean): void {
    const files: Readonly<Record<string, string>> = {
        [PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Feature detection fixture"}),
        [GAME_FILE]: gameSource(folder, guarded),
        [GPU_FILE]: ["export function gpuUsage(): number {", "    return GPUBufferUsage.VERTEX;", "}", ""].join("\n"),
    };
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, path)), {recursive: true});
        writeFileSync(join(folder, path), text);
    }
}

function fixturePath(folder: string, file: string): string {
    return relative(ROOT, join(folder, file)).replace(/\\/g, "/");
}

async function builtForTerminal(folder: string, guarded: boolean): Promise<{readonly exitCode: CommandResult | undefined, readonly errors: string}> {
    writeFixture(folder, guarded);
    let exitCode: CommandResult | undefined;
    const {errors} = await capturedConsole(async () => {
        exitCode = await runCli(["build", "--target", "terminal", "--project", folder]);
    });
    return {exitCode, errors: errors.join("\n")};
}

async function checkTerminalBuilds(folder: string): Promise<void> {
    const folded = await builtForTerminal(folder, true);
    expect(folded.exitCode === EXIT_SUCCESS, `jsengine build --target terminal passes a project whose JSENGINE_HAS_GPU branch is folded away, with the GPU module it imported (${folded.errors})`);
    const unguarded = await builtForTerminal(folder, false);
    const chain = [TERMINAL_MAIN_FILE, GENERATED_GAME_FILE, GENERATED_SYSTEMS_FILE, GAME_FILE].map(file => fixturePath(folder, file));
    const problem = `terminal lacks gpu: ${fixturePath(folder, GPU_FILE)}:${GPU_USE_LINE} uses GPUBufferUsage, via ${chain.join(" -> ")}`;
    expect(unguarded.exitCode === EXIT_FAILURE && unguarded.errors.includes(problem), `an unguarded GPU use fails it with the feature, line and import chain (${unguarded.errors})`);
}

async function main(): Promise<void> {
    if (typeof Bun === "undefined") {
        skipFile("the feature check bundles with Bun.build, so it runs under bun only");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    try {
        await checkTerminalBuilds(folder);
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
    finishTest("feature detection checks", TestEnd.WhenIdle);
}

void main();
