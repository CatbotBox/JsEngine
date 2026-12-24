import {existsSync} from "fs";
import {join} from "path";
import {afterAll, describe, expect, test} from "../engine/testing/harness";
import {checkGeneratedFiles, writeGeneratedFiles} from "./generate/generatedFiles";
import type {GeneratedFiles} from "./generate/generatedFiles";
import {IncrementalGenerator} from "./generate/incrementalGenerator";
import {listProjectFiles} from "./generate/projectSources";
import {hostedProjectPathsOf, projectBelow} from "./project";
import {documentPathsUnder} from "./projectDocuments";
import {REPO_ROOT, repoRelative} from "./repoPaths";
import {classifyDevChanges} from "./serve/devChanges";
import {isIgnoredChange, isInUnlistedProject} from "./serve/devRebuild";
import {BOOK_MANIFEST, bookProject, GUIDE_FILE, HOSTED_PATH, UNLISTED_PATH} from "./testing/bookFixture";
import {ENGINE_KEEPING_PROGRAM_HOST} from "./testing/projectFixture";
import type {ProjectFixture} from "./testing/projectFixture";

const GENERATION_TIMEOUT_MS = 60_000;
const HOSTED_TABLE = "generated/projects.pixels.ts";
const HOSTED_MODULE = "generated/projects/examples-listed.pixels.ts";
const HOSTED_GAME = `${HOSTED_PATH}/generated/game.ts`;
const CHANGED_MANIFEST = "jsengine.project.json";

interface GeneratedBook {
    readonly book: ProjectFixture;
    readonly generated: GeneratedFiles;
}

let written: GeneratedBook | undefined;

function generatedBook(): GeneratedBook {
    if (written === undefined) {
        const book = bookProject();
        written = {book, generated: writeGeneratedFiles(book.folder, ENGINE_KEEPING_PROGRAM_HOST)};
    }
    return written;
}

function outdatedIn(files: GeneratedFiles): string[] {
    return files.files.filter(file => file.state !== "upToDate").map(file => repoRelative(file.path));
}

afterAll(() => written?.book.dispose());

describe("a project folder below another project", () => {
    test("its files and documents are not the outer project's", () => {
        const {book} = generatedBook();
        const belowIt = (path: string) => path.includes("examples/");
        expect(listProjectFiles(book.folder, () => true).filter(belowIt)).toEqual([]);
        expect(documentPathsUnder(book.folder).filter(belowIt)).toEqual([]);
        expect(documentPathsUnder(join(book.folder, HOSTED_PATH))).toEqual(["assets/note.asset.json", "scenes/main.scene.json"]);
    }, GENERATION_TIMEOUT_MS);

    test("the project a file belongs to is found by the first manifest on the way down to it", () => {
        const {book} = generatedBook();
        const below = (path: string) => projectBelow(book.folder, join(book.folder, path));
        expect([GUIDE_FILE, "examples/readme.md", `${HOSTED_PATH}/scripts/tile.ts`, `${UNLISTED_PATH}/${CHANGED_MANIFEST}`].map(below)).toEqual([undefined, undefined, HOSTED_PATH, UNLISTED_PATH]);
    }, GENERATION_TIMEOUT_MS);

    test("its scripts are not scanned for the outer project's schemas and systems", () => {
        const {book} = generatedBook();
        const outer = ["schemas.ts", "systems.ts", "systems.pixels.ts", "schemas.pixels.ts"].map(file => book.read(`generated/${file}`)).join("");
        expect(outer.includes("Guide")).toBe(true);
        expect(["Tile", "Draft"].filter(name => outer.includes(name))).toEqual([]);
        expect(book.read(`${HOSTED_PATH}/generated/schemas.ts`).includes("TileNote")).toBe(true);
    }, GENERATION_TIMEOUT_MS);

    test("generating the outer project generates the listed ones and leaves the others alone", () => {
        const {book, generated} = generatedBook();
        expect(existsSync(join(book.folder, HOSTED_GAME))).toBe(true);
        expect(existsSync(join(book.folder, UNLISTED_PATH, "generated"))).toBe(false);
        expect(generated.warnings).toEqual([]);
        expect(outdatedIn(checkGeneratedFiles(book.folder, ENGINE_KEEPING_PROGRAM_HOST))).toEqual([]);
    }, GENERATION_TIMEOUT_MS);

    test("checking the outer project reports what is out of date in a listed one", () => {
        const {book} = generatedBook();
        const text = book.read(HOSTED_GAME);
        book.write(HOSTED_GAME, `${text}export {};\n`);
        try {
            const outdated = checkGeneratedFiles(book.folder, ENGINE_KEEPING_PROGRAM_HOST).files.filter(file => file.state !== "upToDate");
            expect(outdated.map(file => file.path.endsWith("game.ts"))).toEqual([true]);
        } finally {
            book.write(HOSTED_GAME, text);
        }
    }, GENERATION_TIMEOUT_MS);

    test("the outer project reaches a listed one's code only through an import on demand", () => {
        const {book} = generatedBook();
        expect(book.read(HOSTED_TABLE).includes(`${JSON.stringify(HOSTED_PATH)}: () => import("./projects/examples-listed.pixels"),`)).toBe(true);
        expect(book.read(HOSTED_MODULE).includes(`export {startProject} from "../../${HOSTED_PATH}/generated/game";`)).toBe(true);
        const main = book.read("generated/main.web-pixels.worker.ts");
        expect([main.includes("generatedPixelsHostedProjects"), main.includes(HOSTED_PATH)]).toEqual([true, false]);
        expect(book.read("generated/game.ts").includes("installHostedProjects(world, projectHostedProjects, host);")).toBe(true);
    }, GENERATION_TIMEOUT_MS);

    test("the generator that keeps its programs writes the same files", () => {
        const {book} = generatedBook();
        expect(outdatedIn(new IncrementalGenerator().writeGeneratedFiles([book.folder])[0])).toEqual([]);
    }, GENERATION_TIMEOUT_MS);
});

describe("the list of projects in a manifest", () => {
    test("without a list nothing about projects is generated, and what an earlier list generated is removed", () => {
        const project = bookProject();
        try {
            writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST);
            project.write(CHANGED_MANIFEST, JSON.stringify({...BOOK_MANIFEST, projects: undefined}));
            writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST);
            expect([HOSTED_TABLE, HOSTED_MODULE].filter(file => existsSync(join(project.folder, file)))).toEqual([]);
            const mains = ["game.ts", "main.web-pixels.worker.ts", "main.terminal.ts", "main.editor-pixels.worker.ts"].map(file => project.read(`generated/${file}`)).join("");
            expect(/hostedProjects/i.test(mains)).toBe(false);
        } finally {
            project.dispose();
        }
    }, GENERATION_TIMEOUT_MS);

    test("a listed project cannot list projects of its own", () => {
        const project = bookProject();
        try {
            project.write(`${HOSTED_PATH}/${CHANGED_MANIFEST}`, JSON.stringify({name: "Listed", projects: ["more"]}));
            project.write(`${HOSTED_PATH}/more/${CHANGED_MANIFEST}`, JSON.stringify({name: "More"}));
            expect(() => checkGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST)).toThrow(HOSTED_PATH);
        } finally {
            project.dispose();
        }
    }, GENERATION_TIMEOUT_MS);
});

describe("the dev server's watcher", () => {
    test("a change in a listed project rebuilds, one in an unlisted project does not", () => {
        const {book} = generatedBook();
        const ignored = (path: string) => isInUnlistedProject(book.folder, path, book.folder);
        expect([GUIDE_FILE, `${HOSTED_PATH}/scripts/tile.ts`, `${UNLISTED_PATH}/scripts/draft.ts`].map(ignored)).toEqual([false, false, true]);
        expect(isInUnlistedProject(join(REPO_ROOT, "demo"), "2d/game.ts", join(REPO_ROOT, "demo", "2d"))).toBe(false);
        expect(isIgnoredChange(GUIDE_FILE)).toBe(false);
    }, GENERATION_TIMEOUT_MS);

    test("a data asset of a listed project reloads the page, one of the outer project applies in place", () => {
        const {book} = generatedBook();
        const change = (path: string) => classifyDevChanges([join(book.folder, path)], [book.folder]).kind;
        expect([change("assets/guide.asset.json"), change(`${HOSTED_PATH}/assets/note.asset.json`)]).toEqual(["dataAssets", "code"]);
        expect(hostedProjectPathsOf(book.folder)).toEqual([HOSTED_PATH]);
    }, GENERATION_TIMEOUT_MS);
});
