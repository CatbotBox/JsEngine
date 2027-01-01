import {join} from "path";
import {gunzipSync} from "zlib";
import {describe, expect, test} from "../../engine/testing/harness";
import {zipListing} from "../../editor/project/zipReading";
import {PROJECT_ZIP_LIMITS} from "../../editor/project/projectZip";
import type {ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {CliError} from "../cliArguments";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import type {AssetListingAnswer, AssetListingRequest} from "./assetListingEntry";
import {EXPORTED_PROJECTS_FOLDER} from "./memoryProjectsFolder";
import {NETWORK_LEFT_OUT, SCORES_LEFT_OUT, WebsiteExport} from "./websiteExport";
import {mountWebsiteFiles, websitePartsWith} from "./websiteParts";
import type {EngineParts} from "./engineParts";

type Files = Readonly<Record<string, string>>;

const SLUG = "rock", FOLDER = join(EXPORTED_PROJECTS_FOLDER, SLUG);
const SCENE = "scenes/main.scene.json", SOUND = "sounds/long.wav", LONG_SOUND = "sound ".repeat(20_000);
const ENGINE: EngineParts = {parts: [{code: "var s=text=>globalThis.started=text;", needs: []}], alwaysRun: [], exportsByEntryPoint: {"engine/core": {start: {part: 0, variable: "s"}}, "toolchain/assetListing": {answerAssetListings: {part: 0, variable: "s"}}}};
const MAINS = ["main.web.ts", ...["cells", "pixels", "gpu"].flatMap(backend => [`main.web-${backend}.ts`, `main.web-${backend}.worker.ts`])];
const FILES: Files = {
    "jsengine.project.json": JSON.stringify({name: "Rock", startScene: SCENE}),
    [SCENE]: JSON.stringify({format: "jsengine.scene", version: 1, entities: []}),
    [SOUND]: LONG_SOUND,
    "notes/plan.txt": "not for players",
    "generated/schemas.ts": "export const generatedSchemas = [];",
    ...Object.fromEntries(MAINS.map(file => [`generated/${file}`, `// a remark\nimport {start} from "@jsengine/engine/core";\nstart(${JSON.stringify(file)});\n`])),
};
const LISTED: ProjectAssetManifest = {prefabs: [], files: [{path: SOUND, size: LONG_SOUND.length, mtimeMs: 7, lazy: true}, {path: "models/a.obj", size: 3, mtimeMs: 7, statOnly: true}]};

interface Made {
    readonly site: Readonly<Record<string, Uint8Array>>;
    readonly warnings: readonly string[];
    readonly asked: readonly AssetListingRequest[];
}

async function unpacked(zip: Uint8Array<ArrayBuffer>): Promise<Record<string, Uint8Array>> {
    return Object.fromEntries(await Promise.all(zipListing(zip, PROJECT_ZIP_LIMITS).map(async entry => [entry.path, await entry.unpack()] as const)));
}

async function made(changes: Files = {}, answer: AssetListingAnswer = {listing: {manifest: LISTED, writtenFiles: []}}): Promise<Made> {
    const fileSystem = new MemoryFileSystem(), asked: AssetListingRequest[] = [];
    mountWebsiteFiles(fileSystem, websitePartsWith(ENGINE));
    for (const [path, text] of Object.entries({...FILES, ...changes})) fileSystem.writeText(join(FOLDER, path), text);
    const website = new WebsiteExport({folder: FOLDER, slug: SLUG}, {
        fileSystem,
        engine: ENGINE,
        nowMs: () => 1_000_000_000_000,
        letOthersWork: () => Promise.resolve(),
        listAssets: (_, request) => {
            asked.push(request);
            return Promise.resolve(answer);
        },
    });
    await website.addCode();
    await website.addFiles();
    return {site: await unpacked(await website.zip()), warnings: website.warnings, asked};
}

async function problemsOf(changes: Files, answer?: AssetListingAnswer): Promise<readonly string[]> {
    return await made(changes, answer).then(() => [], (error: unknown) => error instanceof CliError ? [error.message, ...error.details] : [String(error)]);
}

function textOf(bytes: Uint8Array): string {
    return new TextDecoder().decode(bytes);
}

describe("exporting a game as a website", () => {
    test("the zip holds the page, its scripts, the home screen app and what the game loads, and nothing else", async () => {
        const {site, asked} = await made();
        expect(Object.keys(site).sort()).toEqual([
            ".nojekyll", "_headers", "app-icons/any-192.png", "app-icons/any-512.png", "app-icons/apple-touch-180.png", "app-icons/maskable-512.png", "app.webmanifest", "coi-serviceworker.js", "demo.css", "favicon.ico",
            "index.html", "jsengine.assets.json", "jsengine.project.json", "rock-cells.js", "rock-cells.worker.js", "rock-gpu.js", "rock-gpu.worker.js", "rock-pixels.js", "rock-pixels.worker.js", "rock.js", SCENE, `${SOUND}.gz.part0`,
        ].sort());
        expect(textOf(gunzipSync(site[`${SOUND}.gz.part0`]))).toBe(LONG_SOUND);
        expect(asked[0].files.map(({path}) => path).includes(SOUND)).toBe(true);
    });

    test("each script is whole by itself, without remarks or a source map", async () => {
        const script = textOf((await made()).site["rock-gpu.worker.js"]);
        new Function(script)();
        expect((globalThis as {started?: string}).started).toBe("main.web-gpu.worker.ts");
        expect(["import ", "remark", "sourceMappingURL", "exported-projects"].filter(text => script.includes(text))).toEqual([]);
    });

    test("the page asks for the version of each file that is in the zip", async () => {
        const {site} = await made(), page = textOf(site["index.html"]), list = JSON.parse(textOf(site["jsengine.assets.json"])) as ProjectAssetManifest;
        const versionOf = async (bytes: Uint8Array) => Buffer.from(await crypto.subtle.digest("SHA-256", bytes.slice())).toString("hex").slice(0, 16);
        expect(page.includes(`src="rock.js?v=${await versionOf(site["rock.js"])}"`)).toBe(true);
        expect(list.versions?.["rock-pixels.js"]).toBe(await versionOf(site["rock-pixels.js"]));
        expect(list.files).toEqual([{path: SOUND, size: LONG_SOUND.length, mtimeMs: 7, lazy: true, gzipParts: [site[`${SOUND}.gz.part0`].length]}, LISTED.files[1]]);
    });

    test("it says what a plain web host leaves out", async () => {
        const project = {name: "Rock", startScene: SCENE, targets: {web: {}, server: {}}, resources: [{type: "LeaderboardSettings", path: "assets/boards.asset.json"}]};
        const {warnings} = await made({"jsengine.project.json": JSON.stringify(project), "assets/boards.asset.json": "{}"});
        expect(warnings).toEqual([SCORES_LEFT_OUT, NETWORK_LEFT_OUT]);
    });

    test("mistakes are named with their place, and files outside the project are not followed", async () => {
        expect((await problemsOf({"generated/main.web.ts": "const = 1;"}))[1].startsWith("generated/main.web.ts:1 ")).toBe(true);
        expect(await problemsOf({}, {error: "scenes/main.scene.json is broken"})).toEqual(["The files that the game loads could not be listed:", "scenes/main.scene.json is broken"]);
        for (const path of ["../other/secret.txt", "/etc/passwd", "missing.png"]) {
            expect(await problemsOf({}, {listing: {manifest: {prefabs: [], files: [{path, size: 1, mtimeMs: 1}]}, writtenFiles: []}})).toEqual([`The game loads ${path}, which is not a file of the project.`]);
        }
        expect((await problemsOf({"index.html": "mine"}, {listing: {manifest: {prefabs: [], files: [{path: "index.html", size: 1, mtimeMs: 1}]}, writtenFiles: []}}))[0].startsWith("index.html has the name of a file")).toBe(true);
    });
});
