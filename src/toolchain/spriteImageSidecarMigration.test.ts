import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {describe, expect, test} from "../engine/testing/harness";
import {SPRITE_IMAGE_SIDECAR_FORMAT, SPRITE_IMAGE_SIDECAR_VERSION} from "../engine/rendering/2d/spriteImageSidecar";
import {CliError} from "./cliArguments";
import {pendingMigrations} from "./projectMigration";

const SIDECAR_PATH = "art/glow.png.sprite.json";
const PIXELS_PER_UNIT = 4;

function migrationProblemsOf(version: number): string[] {
    const root = mkdtempSync(join(tmpdir(), "jsengine-migrate-"));
    try {
        const target = join(root, SIDECAR_PATH);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, JSON.stringify({format: SPRITE_IMAGE_SIDECAR_FORMAT, version, pixelsPerUnit: PIXELS_PER_UNIT}));
        expect(pendingMigrations(root)).toEqual([]);
        return [];
    } catch (error) {
        if (error instanceof CliError) return [...error.details];
        throw error;
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
}

describe("jsengine migrate and sprite image sidecars", () => {
    test("a current sidecar needs no migration", () => {
        expect(migrationProblemsOf(SPRITE_IMAGE_SIDECAR_VERSION)).toEqual([]);
    });

    test("a sidecar from a newer engine is reported naming the file", () => {
        const problems = migrationProblemsOf(SPRITE_IMAGE_SIDECAR_VERSION + 1);
        expect(problems.length).toBe(1);
        expect(problems[0].includes(SIDECAR_PATH) && problems[0].includes("newer")).toBe(true);
    });
});
