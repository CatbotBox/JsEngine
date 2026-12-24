import {existsSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, expect, test} from "../../engine/testing/harness";
import {bundleProjectCode} from "./bundleMetafile";

const FOLDER_PREFIX = "jsengine-bundle-";
const MACRO_MODULE = "stamp.ts";
const MACRO_IMPORTS: readonly string[] = [
    `import {stamp} from "./stamp" with {type: "macro"};`,
    String.raw`import {stamp} from "./stamp" with {"type": "\u006dacro"};`,
    `import {stamp} from "macro:./stamp";`,
];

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
        const {success, logs} = await bundleProjectCode({entrypoints: [entry], target: "browser", metafile: true, throw: false});
        expect([macroImport, success, String(logs[0]).includes("Macros are disabled"), existsSync(ranMark)]).toEqual([macroImport, false, true, false]);
    }
});
