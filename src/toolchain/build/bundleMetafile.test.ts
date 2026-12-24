import {realpathSync} from "fs";
import {join} from "path";
import {afterAll, describe, expect, test} from "../../engine/testing/harness";
import {LinkedFolder} from "../testing/linkedFolder";
import {ProjectFixture} from "../testing/projectFixture";
import {bundleChunksOf, bundleInputsOf, dynamicallyImportedModules, requireMetafile} from "./bundleMetafile";
import type {MetafileBuildConfig, MetafileBuildOutput} from "./bundleMetafile";

const ENTRY_FILE = "main.ts";
const IMPORTED_FILE = "now.ts";
const ON_DEMAND_FILE = "later.ts";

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
