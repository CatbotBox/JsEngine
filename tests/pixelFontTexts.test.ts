import {describe, expect, test} from "../src/engine/testing/harness";
import {ASCII_PIXEL_FONT} from "../src/engine/rendering/text/asciiPixelFont";
import type * as Fs from "fs";
import type * as Path from "path";
import type * as TypeScript from "typescript";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;
const ts = require("typescript") as typeof TypeScript;

const ROOT = path.join(__dirname, "..");
const TEXT_FOLDERS = ["src", "demo", "docs/assets", "docs/examples", "docs/scenes", "docs/scripts"];
const SKIPPED_FOLDERS = new Set(["dist", "dist-prod", "generated", "node_modules", "testing", ".jsengine"]);
const TEXT_FILE = /\.(ts|json)$/;
const TEST_FILE = /(\.test|Test[A-Z]\w*)\.ts$/;
const SCRIPT_SUFFIX = ".ts";
const CONTROL_CHARACTER = /\p{Cc}/u;
const FILES_NAMING_CHARACTERS_THEY_DO_NOT_SHOW: ReadonlySet<string> = new Set([
    "src/engine/markdown/parseMarkdown.ts",
    "src/engine/online/playerName.ts",
    "src/engine/tileMaps/tileKindsOfPicture.ts",
    "src/hosts/terminal/ansi/glyphText.ts",
]);
const SCAN_TIMEOUT_MS = 60_000;

function textFilesIn(folder: string): string[] {
    return fs.readdirSync(path.join(ROOT, folder), {withFileTypes: true}).flatMap(entry => {
        const file = `${folder}/${entry.name}`;
        if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : textFilesIn(file);
        const isShown = TEXT_FILE.test(entry.name) && !TEST_FILE.test(entry.name) && !FILES_NAMING_CHARACTERS_THEY_DO_NOT_SHOW.has(file);
        return isShown ? [file] : [];
    });
}

function isTemplatePart(node: TypeScript.Node): node is TypeScript.TemplateLiteralLikeNode {
    return ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node);
}

function scriptTexts(source: string): string[] {
    const texts: string[] = [];
    const visit = (node: TypeScript.Node): void => {
        if (ts.isStringLiteralLike(node) || isTemplatePart(node)) texts.push(node.text ?? "");
        ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest));
    return texts;
}

function charactersOutsideFont(file: string): string[] {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const texts = file.endsWith(SCRIPT_SUFFIX) ? scriptTexts(source) : [JSON.stringify(JSON.parse(source))];
    return [...new Set(texts.join(""))].filter(character => !CONTROL_CHARACTER.test(character) && !ASCII_PIXEL_FONT.hasGlyph(character.codePointAt(0)!));
}

describe("the texts of the engine, the editor, the demos and the documentation", () => {
    test("use only characters the pixel font has", () => {
        const missing = TEXT_FOLDERS.flatMap(textFilesIn).flatMap(file => charactersOutsideFont(file).map(character => `${file}: ${character}`));
        expect(missing).toEqual([]);
    }, SCAN_TIMEOUT_MS);
});
