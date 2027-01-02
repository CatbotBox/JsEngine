import {existsSync, readdirSync, readFileSync, rmSync} from "fs";
import {basename, dirname, join, relative} from "path";
import {afterAll, describe, expect, test} from "../../engine/testing/harness";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import {failureOf} from "../../engine/testing/promises";
import {dataAssetText, sceneText} from "../../engine/testing/sceneDocuments";
import type {AssetManifestFile, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {fileVersionOf} from "../fileVersion";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {projectSlug} from "../projectLayout";
import {slashed, SOURCE_ROOT, webDistOf} from "../repoPaths";
import {bookProject, GUIDE_FILE, HOSTED_CODE_TEXT, HOSTED_MODEL_FILE, HOSTED_NOTE_FILE, HOSTED_PATH, PRIVATE_TEXT, UNLISTED_PATH} from "../testing/bookFixture";
import {LinkedFolder} from "../testing/linkedFolder";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../testing/projectFixture";
import {buildWebSite} from "./webBuild";

const BUILD_TIMEOUT_MS = 120_000;
const CHUNKS_FOLDER = "chunks";
const ON_DEMAND_IMPORT = /import\("(\.\/[^"]+)"\)/g;
const STATIC_IMPORT = /(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;
const PRODUCTION = {prod: true};
const DEVELOPMENT = {prod: false};
const ISOLATION_SCRIPT = "coi-serviceworker.js";
const ISOLATION_SCRIPT_SOURCES = ["firstVisitIsolation.js", ISOLATION_SCRIPT].map(file => join(SOURCE_ROOT, "hosts", "web", file));
const LATER_TEXT = "words that are only read later";

interface BuildKind {
    readonly prod: boolean;
}

class BuiltSite {
    public readonly folder: string;
    public readonly files: readonly string[];

    private constructor(private readonly project: ProjectFixture, private readonly projectFolder: string, {prod}: BuildKind) {
        this.folder = join(webDistOf(prod), projectSlug(projectFolder));
        this.files = readdirSync(this.folder, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile())
            .map(entry => slashed(relative(this.folder, join(entry.parentPath, entry.name)))).sort();
    }

    public static async of(project: ProjectFixture, kind: BuildKind, projectFolder: string = project.folder): Promise<BuiltSite> {
        writeGeneratedFiles(projectFolder, ENGINE_KEEPING_PROGRAM_HOST);
        await buildWebSite({target: "web", project: projectFolder, prod: kind.prod, regenerate: false});
        return new BuiltSite(project, projectFolder, kind);
    }

    public read(file: string): string {
        return readFileSync(join(this.folder, file), "utf8");
    }

    public manifest(): ProjectAssetManifest {
        return JSON.parse(this.read("jsengine.assets.json")) as ProjectAssetManifest;
    }

    public workerFile(backend: string): string {
        return `${projectSlug(this.projectFolder)}-${backend}.worker.js`;
    }

    public importsOf(file: string, pattern: RegExp): string[] {
        return [...this.read(file).matchAll(pattern)].map(match => slashed(join(dirname(file), match[1])));
    }

    public loadedWith(file: string): string[] {
        const loaded = new Set([file]);
        for (const each of loaded) for (const imported of this.importsOf(each, STATIC_IMPORT)) loaded.add(imported);
        return [...loaded];
    }

    public remove(): void {
        rmSync(this.folder, {recursive: true, force: true});
        this.project.dispose();
    }
}

for (const kind of [PRODUCTION, DEVELOPMENT]) {
    describe(`a ${kind.prod ? "production" : "development"} web build of a project that lists another`, () => {
        let building: Promise<BuiltSite> | undefined;
        const builtSite = () => building ??= BuiltSite.of(bookProject(), kind);

        afterAll(async () => (await building)?.remove());

        test("nothing private is shipped: no loose file, no unlisted project, no manifest entry of either", async () => {
            const site = await builtSite();
            const listed = site.manifest().files.map(file => file.path);
            const isPrivate = (path: string) => path.includes("plans") || path.includes(UNLISTED_PATH);
            expect([...site.files, ...listed].filter(isPrivate)).toEqual([]);
            expect(site.files.filter(file => site.read(file).includes(PRIVATE_TEXT))).toEqual([]);
            expect(site.files.filter(file => !file.endsWith(".map") && /DraftSystem|DraftPass|DraftNote/.test(site.read(file)))).toEqual([]);
        }, BUILD_TIMEOUT_MS);

        test("the listed project's data and asset files are shipped in its folder, and its files are fetched when it starts or later", async () => {
            const site = await builtSite();
            const expected = ["jsengine.project.json", "scenes/main.scene.json", "assets/note.asset.json", HOSTED_NOTE_FILE].map(file => `${HOSTED_PATH}/${file}`);
            expect(expected.filter(file => !site.files.includes(file))).toEqual([]);
            const files = new Map(site.manifest().files.map(({size: _, mtimeMs: __, ...file}): [string, Omit<AssetManifestFile, "size" | "mtimeMs">] => [file.path, file]));
            expect(files.get(GUIDE_FILE)).toEqual({path: GUIDE_FILE, lazy: true});
            expect(files.get(`${HOSTED_PATH}/${HOSTED_NOTE_FILE}`)).toEqual({path: `${HOSTED_PATH}/${HOSTED_NOTE_FILE}`, lazy: true});
            const hosted = [...files.values()].filter(file => file.path.startsWith(HOSTED_PATH));
            expect(hosted.every(file => file.lazy === true || file.statOnly === true)).toBe(true);
            expect(hosted.some(file => file.path.includes(HOSTED_MODEL_FILE) && file.startOf === HOSTED_PATH)).toBe(true);
        }, BUILD_TIMEOUT_MS);

        test("the listed project's code is in files of its own that the page does not fetch at first", async () => {
            const site = await builtSite();
            for (const backend of RENDER_BACKEND_KINDS) {
                const worker = site.workerFile(backend);
                const first = site.loadedWith(worker);
                const onDemand = site.importsOf(worker, ON_DEMAND_IMPORT);
                expect([onDemand.length, onDemand.filter(file => !site.files.includes(file) || first.includes(file))]).toEqual([1, []]);
                expect(first.filter(file => site.read(file).includes(HOSTED_CODE_TEXT))).toEqual([]);
                expect(onDemand.flatMap(file => site.loadedWith(file)).some(file => site.read(file).includes(HOSTED_CODE_TEXT))).toBe(true);
            }
            const page = site.read("index.html") + site.read(`${projectSlug(site.folder)}.js`);
            expect(page.includes(CHUNKS_FOLDER)).toBe(false);
        }, BUILD_TIMEOUT_MS);

        test("the isolation script is the one for first visits, followed by the vendored one as it is", async () => {
            const site = await builtSite();
            expect(site.read(ISOLATION_SCRIPT)).toBe(ISOLATION_SCRIPT_SOURCES.map(file => readFileSync(file, "utf8")).join("\n"));
        }, BUILD_TIMEOUT_MS);

        test("a code file fetched on demand exports what starts the listed project", async () => {
            const site = await builtSite();
            const [chunk] = site.importsOf(site.workerFile("cells"), ON_DEMAND_IMPORT);
            const code = await import(join(site.folder, chunk)) as Record<string, unknown>;
            expect(["backendSystems", "hostSchemas", "passes", "startProject"].filter(name => code[name] === undefined)).toEqual([]);
        }, BUILD_TIMEOUT_MS);
    });
}

describe("the file versions of a production build", () => {
    const listFile = "jsengine.assets.json", pageFile = "index.html";
    const LISTED_VERSIONS = /id="file-versions">([^<]*)</;

    test("are those of the files on disk, in the list and on the page, and the same for every build of the same sources", async () => {
        const project = bookProject(), site = await BuiltSite.of(project, PRODUCTION);
        try {
            const versionOnDisk = (file: string) => fileVersionOf(readFileSync(join(site.folder, file)));
            const versionsOnDisk = (files: readonly string[]) => Object.fromEntries(files.map(file => [file, versionOnDisk(file)]));
            const page = site.read(pageFile), list = site.read(listFile), slug = projectSlug(site.folder), bundles = RENDER_BACKEND_KINDS.flatMap(backend => [`${slug}-${backend}.js`, site.workerFile(backend)]);
            const packed = new Set((site.manifest().packs ?? []).flatMap(({files}) => files.map(({path}) => path)));
            expect(packed.size > 0).toBe(true);
            expect(site.manifest().versions).toEqual(versionsOnDisk(site.files.filter(file => file !== listFile && file !== pageFile && !packed.has(file))));
            expect([`${HOSTED_PATH}/${HOSTED_NOTE_FILE}`, "scenes/main.scene.json", GUIDE_FILE].filter(file => site.manifest().versions?.[file] === undefined && !packed.has(file))).toEqual([]);
            expect(site.files.some(file => file.startsWith(CHUNKS_FOLDER) && site.importsOf(file, STATIC_IMPORT).some(imported => bundles.includes(imported)))).toBe(false);
            expect(JSON.parse(LISTED_VERSIONS.exec(page)?.[1] ?? "{}")).toEqual(versionsOnDisk([...bundles, listFile]));
            expect([`src="${slug}.js?v=${versionOnDisk(`${slug}.js`)}"`, `href="demo.css?v=${versionOnDisk("demo.css")}"`].filter(reference => !page.includes(reference))).toEqual([]);
            const again = await BuiltSite.of(project, PRODUCTION);
            expect([again.read(pageFile) === page, again.read(listFile) === list]).toEqual([true, true]);
        } finally {
            site.remove();
        }
    }, BUILD_TIMEOUT_MS);

    test("do not let a project file take the place of the page or the list, which are written last", async () => {
        for (const taken of [pageFile, listFile]) {
            const project = bookProject(), folder = join(webDistOf(PRODUCTION.prod), projectSlug(project.folder));
            project.write("assets/guide.asset.json", dataAssetText("Guide", {text: {path: taken}}));
            project.write(taken, "a file of the project");
            try {
                expect((await failureOf(BuiltSite.of(project, PRODUCTION))).includes(`would overwrite ${basename(folder)}/${taken}`)).toBe(true);
            } finally {
                rmSync(folder, {recursive: true, force: true});
                project.dispose();
            }
        }
    }, BUILD_TIMEOUT_MS);

    test("are in no development build", async () => {
        const site = await BuiltSite.of(bookProject(), DEVELOPMENT);
        try {
            expect([site.manifest().versions, /\?v=|file-versions|onerror/.test(site.read(pageFile))]).toEqual([undefined, false]);
        } finally {
            site.remove();
        }
    }, BUILD_TIMEOUT_MS);
});

describe("a web build of a project in a folder reached through a link", () => {
    test("has the listed project's code in files of its own, and takes its name from the link", async () => {
        const project = bookProject(), link = new LinkedFolder(project.folder, `${basename(project.folder)}-link`);
        const site = await BuiltSite.of(project, DEVELOPMENT, link.path);
        try {
            const worker = site.workerFile("pixels"), onDemand = site.importsOf(worker, ON_DEMAND_IMPORT);
            expect(onDemand.length).toBe(1);
            expect(site.loadedWith(worker).filter(file => site.read(file).includes(HOSTED_CODE_TEXT))).toEqual([]);
            expect(onDemand.flatMap(file => site.loadedWith(file)).some(file => site.read(file).includes(HOSTED_CODE_TEXT))).toBe(true);
        } finally {
            site.remove();
            link.dispose();
        }
    }, BUILD_TIMEOUT_MS);
});

describe("code on demand in a project's own scripts", () => {
    const files = {
        "scenes/main.scene.json": sceneText({name: "Page", components: {}}),
        "scripts/later.ts": `export const LATER = ${JSON.stringify(LATER_TEXT)};\n`,
    };
    const readerImporting = (statement: string) => `import {System} from "@jsengine/engine/core";\n${statement}\nexport class Reader extends System {\n    public text = "";\n\n    public onUpdate(): void {\n        void read().then(text => this.text = text);\n    }\n}\n`;

    test("a script imported on demand becomes a file of its own", async () => {
        const site = await BuiltSite.of(new ProjectFixture({...files, "scripts/reader.ts": readerImporting(`const read = async () => (await import("./later")).LATER;`)}), PRODUCTION);
        try {
            const worker = site.workerFile("pixels");
            expect(site.loadedWith(worker).some(file => site.read(file).includes(LATER_TEXT))).toBe(false);
            expect(site.importsOf(worker, ON_DEMAND_IMPORT).concat(site.loadedWith(worker).flatMap(file => site.importsOf(file, ON_DEMAND_IMPORT))).some(file => site.read(file).includes(LATER_TEXT))).toBe(true);
        } finally {
            site.remove();
        }
    }, BUILD_TIMEOUT_MS);

    test("a project without one keeps a single file per worker", async () => {
        const site = await BuiltSite.of(new ProjectFixture({...files, "scripts/reader.ts": readerImporting(`import {LATER} from "./later";\nconst read = async () => LATER;`)}), PRODUCTION);
        try {
            expect(existsSync(join(site.folder, CHUNKS_FOLDER))).toBe(false);
            expect(site.read(site.workerFile("pixels")).includes(LATER_TEXT)).toBe(true);
        } finally {
            site.remove();
        }
    }, BUILD_TIMEOUT_MS);
});
