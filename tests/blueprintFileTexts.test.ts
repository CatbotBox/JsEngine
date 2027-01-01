import {describe, expect, test} from "../src/engine/testing/harness";
import {blueprintJsonText, blueprintJsonOf} from "../src/engine/blueprints/blueprintFile";
import type * as Fs from "fs";
import type * as Path from "path";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;

const ROOT = path.join(__dirname, "..");
const SEARCHED_ROOTS = ["demo", "docs", "src", "tests"].map(folder => path.join(ROOT, folder));
const SKIPPED_FOLDERS = new Set(["dist", "dist-prod", "node_modules", "generated"]);
const BLUEPRINT_SUFFIX = ".blueprint.json";
const SCAN_TIMEOUT_MS = 30_000;

function blueprintFilesUnder(folder: string): string[] {
    return fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : blueprintFilesUnder(full);
        return entry.name.endsWith(BLUEPRINT_SUFFIX) ? [full] : [];
    });
}

function fromRoot(file: string): string {
    return path.relative(ROOT, file).replace(/\\/g, "/");
}

describe("checked-in blueprint files", () => {
    test("every blueprint file in demo, docs, src and tests is already in the editor's save form, so a first save changes nothing", () => {
        const files = SEARCHED_ROOTS.flatMap(blueprintFilesUnder);
        expect(files.length).toBeGreaterThan(0);
        const differing = files.filter(file => {
            const text = fs.readFileSync(file, "utf8");
            return blueprintJsonText(blueprintJsonOf(text, fromRoot(file))) !== text;
        });
        expect(differing.map(fromRoot)).toEqual([]);
    }, SCAN_TIMEOUT_MS);
});
