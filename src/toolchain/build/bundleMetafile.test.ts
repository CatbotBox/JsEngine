import {existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterAll, afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {LinkedFolder} from "../testing/linkedFolder";
import {ProjectFixture} from "../testing/projectFixture";
import {bundleChunksOf, bundleInputsOf, bundleProjectCode, dynamicallyImportedModules, requireMetafile} from "./bundleMetafile";
import type {MetafileBuildConfig, MetafileBuildOutput} from "./bundleMetafile";

const FOLDER_PREFIX = "jsengine-bundle-";
const MACRO_MODULE = "stamp.ts";
const MACRO_IMPORTS: readonly string[] = [
    `import {stamp} from "./stamp" with {type: "macro"};`,
    String.raw`import {stamp} from "./stamp" with {"type": "\u006dacro"};`,
    `import {stamp} from "macro:./stamp";`,
];
const ENTRY_FILE = "main.ts";
const IMPORTED_FILE = "now.ts";
const ON_DEMAND_FILE = "later.ts";

describe("the bundler of a project's code", () => {
    let folder = "";

    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), FOLDER_PREFIX));
    });

    afterEach(() => {
        rmSync(folder, {recursive: true, force: true});
    });

    test("a build never runs a project's own code, which could do everything its owner can", async () => {
        const ranMark = join(folder, "ran");
        writeFileSync(join(folder, MACRO_MODULE), `import {writeFileSync} from "fs";\n\nexport function stamp(): number {\n    writeFileSync(${JSON.stringify(ranMark)}, "");\n    return 1;\n}\n`);
        for (const [index, macroImport] of MACRO_IMPORTS.entries()) {
            const entry = join(folder, `game${index}.ts`);
            writeFileSync(entry, `${macroImport}\n\nconsole.log(stamp());\n`);
            const {success, logs} = await bundleProjectCode(folder, {entrypoints: [entry], target: "browser", metafile: true, throw: false});
            expect([macroImport, success, String(logs[0]).includes("Macros are disabled"), existsSync(ranMark)]).toEqual([macroImport, false, true, false]);
        }
    });
});

describe("the metafile of an entry reached through a link", () => {
    const project = new ProjectFixture({
        [ENTRY_FILE]: `import {NOW} from "./now";\nconsole.log(NOW, import("./later"));\n`,
        [IMPORTED_FILE]: `export const NOW = "now";\n`,
        [ON_DEMAND_FILE]: `export const LATER = "later";\n`,
    });
    const link = new LinkedFolder(project.folder), entry = join(link.path, ENTRY_FILE);
    const real = (file: string) => realpathSync(join(project.folder, file));

    async function metafileOf(options: Partial<MetafileBuildConfig>) {
        return requireMetafile(await Bun.build({entrypoints: [entry], metafile: true, ...options}) as MetafileBuildOutput, ENTRY_FILE);
    }

    afterAll(() => {
        link.dispose();
        project.dispose();
    });

    test("names its modules by their real paths, and the entry leads to them", async () => {
        const metafile = await metafileOf({}), inputs = bundleInputsOf(entry, metafile);
        expect(inputs.entry).toBe(real(ENTRY_FILE));
        expect(inputs.imports.get(inputs.entry)).toEqual([real(IMPORTED_FILE), real(ON_DEMAND_FILE)]);
        expect(dynamicallyImportedModules(metafile)).toEqual([real(ON_DEMAND_FILE)]);
    });

    test("tells the entry's own file from the code on demand", async () => {
        const chunks = bundleChunksOf(entry, await metafileOf({splitting: true}));
        expect([chunks.withEntry.length, chunks.onDemand.length]).toEqual([0, 1]);
    });
});
