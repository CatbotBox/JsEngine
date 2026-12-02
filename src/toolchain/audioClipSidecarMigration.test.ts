import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {describe, expect, test} from "../engine/testing/harness";
import {AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_VERSION} from "../engine/audio/audioClipSidecar";
import {CliError} from "./cliArguments";
import {pendingMigrations} from "./projectMigration";

const SIDECAR_PATH = "sounds/hum.wav.clip.json";

function withProjectFile(text: string, run: (root: string) => void): void {
    const root = mkdtempSync(join(tmpdir(), "jsengine-migrate-"));
    try {
        const target = join(root, SIDECAR_PATH);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
        run(root);
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
}

function problemsOf(root: string): string[] {
    try {
        pendingMigrations(root);
    } catch (error) {
        if (error instanceof CliError) return [...error.details];
        throw error;
    }
    return [];
}

describe("jsengine migrate and audio clip sidecars", () => {
    test("a current sidecar needs no migration", () => {
        withProjectFile(JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, preload: false}), root => {
            expect(pendingMigrations(root)).toEqual([]);
        });
    });

    test("a sidecar from a newer engine is reported naming the file", () => {
        withProjectFile(JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION + 1, preload: false}), root => {
            const problems = problemsOf(root);
            expect(problems.length).toBe(1);
            expect(problems[0].includes(SIDECAR_PATH) && problems[0].includes("newer")).toBe(true);
        });
    });
});
