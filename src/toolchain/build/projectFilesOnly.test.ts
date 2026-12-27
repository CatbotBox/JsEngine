import {Database} from "bun:sqlite";
import {mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterAll, describe, expect, test} from "../../engine/testing/harness";
import {newOwnerKeyValue} from "../../editor/desktop";
import {OWNER_KEY_FILE} from "../serve/keptOwnerKey";
import {ProjectFixture} from "../testing/projectFixture";
import {bundleProjectCode} from "./bundleMetafile";
import type {MetafileBuildConfig, MetafileBuildOutput} from "./bundleMetafile";

const AWAY_PREFIX = "jsengine-away-";
const ENTRY = "scripts/main.ts";
const SECRET = newOwnerKeyValue();
const TARGETS = ["browser", "bun"] as const;
const BUILD_TIMEOUT_MS = 60_000;

const away = realpathSync(mkdtempSync(join(tmpdir(), AWAY_PREFIX))), project = new ProjectFixture();

const AWAY_FILES: Readonly<Record<string, string>> = {
    [OWNER_KEY_FILE]: SECRET,
    "secret.txt": SECRET,
    "secret.json": JSON.stringify({token: SECRET}),
    "secret.ts": `export const token = "${SECRET}";\nexport default token;\n`,
    "secret.toml": `token = "${SECRET}"\n`,
    "secret.yaml": `token: ${SECRET}\n`,
    "secret.css": `body { content: "${SECRET}"; }\n`,
    "secret.html": `<p>${SECRET}</p>\n`,
    "secret.wasm": SECRET,
};

const OUTSIDE_IMPORTS: Readonly<Record<string, string>> = {
    "the owner's key as text": `import token from "${away}/${OWNER_KEY_FILE}" with {type: "text"};\nconsole.log(token);\n`,
    "the owner's key as json, whose fault would name it": `import token from "${away}/${OWNER_KEY_FILE}" with {type: "json"};\nconsole.log(token);\n`,
    "text": `import token from "${away}/secret.txt" with {type: "text"};\nconsole.log(token);\n`,
    "a file": `import token from "${away}/secret.txt" with {type: "file"};\nconsole.log(token);\n`,
    "json": `import token from "${away}/secret.json";\nconsole.log(token);\n`,
    "toml": `import token from "${away}/secret.toml";\nconsole.log(token);\n`,
    "yaml": `import token from "${away}/secret.yaml";\nconsole.log(token);\n`,
    "wasm": `import token from "${away}/secret.wasm";\nconsole.log(token);\n`,
    "html": `import token from "${away}/secret.html" with {type: "text"};\nconsole.log(token);\n`,
    "css": `import "${away}/secret.css";\n`,
    "a picture that css names": `import "./look.css";\n`,
    "a style sheet that css imports": `import "./importing.css";\n`,
    "code": `import {token} from "${away}/secret.ts";\nconsole.log(token);\n`,
    "code passed on": `export * from "${away}/secret.ts";\n`,
    "require": `console.log(require("${away}/secret.json"));\n`,
    "code on demand": `console.log(await import("${away}/secret.ts"));\n`,
    "a path of tsconfig.json": `import {token} from "mapped";\nconsole.log(token);\n`,
    "a link in the project": `import token from "./linked.txt" with {type: "text"};\nconsole.log(token);\n`,
    "git's own settings in the project": `import token from "../.git/config" with {type: "text"};\nconsole.log(token);\n`,
};

for (const [file, text] of Object.entries(AWAY_FILES)) writeFileSync(join(away, file), text);
project.write("tsconfig.json", JSON.stringify({compilerOptions: {paths: {mapped: [`${away}/secret.ts`]}}}));
project.write("scripts/look.css", `body { background: url("${away}/secret.txt"); }\n`);
project.write("scripts/importing.css", `@import "${away}/secret.css";\n`);
project.write("scripts/own.json", JSON.stringify({own: "own data"}));
project.write("scripts/own.txt", "own text");
project.write("node_modules/pack/index.js", `export const packed = "own package";\n`);
project.write(".git/config", SECRET);
symlinkSync(join(away, "secret.txt"), join(project.folder, "scripts", "linked.txt"));

async function bundled(code: string, config: Partial<MetafileBuildConfig> = {}): Promise<MetafileBuildOutput> {
    project.write(ENTRY, code);
    return await bundleProjectCode(project.folder, {entrypoints: [join(project.folder, ENTRY)], metafile: true, throw: false, ...config});
}

async function textOf({outputs}: MetafileBuildOutput): Promise<string> {
    return (await Promise.all(outputs.map(output => output.text()))).join("\n");
}

describe("the code of a project", () => {
    afterAll(() => {
        project.dispose();
        rmSync(away, {recursive: true, force: true});
    });

    test("takes in no file from outside the project, whatever way it names it, and the refusal shows nothing of the file", async () => {
        for (const target of TARGETS) {
            for (const [way, code] of Object.entries(OUTSIDE_IMPORTS)) {
                const result = await bundled(code, {target}), said = result.logs.map(String).join("\n");
                expect([way, target, result.success, said.includes("is not a file of the project"), said.includes(SECRET), await textOf(result)]).toEqual([way, target, false, true, false, ""]);
            }
        }
    }, BUILD_TIMEOUT_MS);

    test("takes in no database that is to be embedded", async () => {
        const database = new Database(join(away, "secret.db"));
        database.run("create table tokens (token text)");
        database.close();
        const {success, logs} = await bundled(`import tokens from "${away}/secret.db" with {type: "sqlite", embed: "true"};\nconsole.log(tokens);\n`, {target: "bun"});
        const said = logs.map(String).join("\n");
        expect([success, said.includes("is not a file of the project") || said]).toEqual([false, true]);
    });

    test("uses its own files, its packages and the engine", async () => {
        const result = await bundled(`import data from "./own.json";\nimport text from "./own.txt" with {type: "text"};\nimport {packed} from "pack";\nimport {World} from "@jsengine/engine/core";\nconsole.log(data, text, packed, World);\n`, {target: "browser"});
        const text = await textOf(result);
        expect([result.success, ...["own data", "own text", "own package", "class World"].map(part => text.includes(part))]).toEqual([true, true, true, true, true]);
    });
});
