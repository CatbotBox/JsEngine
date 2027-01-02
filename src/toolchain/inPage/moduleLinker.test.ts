import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {pathToFileURL} from "url";
import {inlineSourceMapText, SourceMap} from "../../editor/model/sourceMaps";
import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {ModuleLinker, TOP_LEVEL_AWAIT_ERROR} from "./moduleLinker";
import type {LinkResult} from "./moduleLinker";

const PROJECT = "/project";
const ENTRY = `${PROJECT}/main.ts`;
const ENGINE_MODULE = `export const $engine$core = {named: "core", started: () => "started"};`;
const MANY_LINES = 200_000;
const RESULT_KEY = "linkedTestResult";

type Files = Readonly<Record<string, string>>;

function projectOf(files: Files): {readonly fileSystem: MemoryFileSystem; link(): LinkResult} {
    const fileSystem = new MemoryFileSystem(), linker = new ModuleLinker(fileSystem);
    for (const [path, text] of Object.entries(files)) fileSystem.writeText(join(PROJECT, path), text);
    return {fileSystem, link: () => linker.link({projectFolder: PROJECT, entry: ENTRY, engineUrl: "./engine.js", engineEntryPoints: new Set(["engine/core"]), constants: {JSENGINE_HAS_DOM: "true", "globalThis.JSENGINE_BLUEPRINT_TRACE": "true"}})};
}

function codeOf(result: LinkResult): string {
    if (!result.ok) throw new Error(result.errors.join("\n"));
    return result.code;
}

function errorsOf(files: Files): readonly string[] {
    const result = projectOf(files).link();
    return result.ok ? [] : result.errors;
}

async function runResultOf(files: Files): Promise<unknown> {
    const folder = mkdtempSync(join(tmpdir(), "jsengine-linked-"));
    try {
        writeFileSync(join(folder, "engine.js"), ENGINE_MODULE);
        writeFileSync(join(folder, "main.js"), codeOf(projectOf(files).link()));
        writeFileSync(join(folder, "package.json"), JSON.stringify({type: "module"}));
        await import(pathToFileURL(join(folder, "main.js")).href);
        return (globalThis as Record<string, unknown>)[RESULT_KEY];
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

function result(expression: string): string {
    return `(globalThis as Record<string, unknown>)[${JSON.stringify(RESULT_KEY)}] = ${expression};`;
}

describe("linking a project's modules", () => {
    test("modules reach each other, the engine, JSON and the constants of the target", async () => {
        expect(await runResultOf({
            "main.ts": `import {named} from "@jsengine/engine/core";\nimport settings, {speed} from "./settings.json";\nimport list from "./list.json";\nimport {twice} from "./maths";\nimport type {Unused} from "./types";\nconst none: Unused | undefined = undefined;\n${result("[named, settings.speed, speed, list, twice(4), JSENGINE_HAS_DOM, none]")}`,
            "settings.json": `{"speed": 3}`,
            "list.json": "[1, 2]",
            "maths/index.ts": `export * from "./twice";`,
            "maths/twice.ts": "export const twice = (value: number) => value * 2;",
            "types.ts": "export interface Unused { readonly a: number }",
        })).toEqual(["core", 3, 3, [1, 2], 8, true, undefined]);
    });

    test("a module runs once, in import order, and modules that import each other see later values", async () => {
        expect(await runResultOf({
            "main.ts": `import {order} from "./order";\nimport {first} from "./first";\nimport "./second";\n${result("[order.join(), first()]")}`,
            "order.ts": "export const order: string[] = [];",
            "first.ts": `import {order} from "./order";\nimport {second} from "./second";\norder.push("first");\nexport const name = "named late";\nexport function first(): string { return second(); }`,
            "second.ts": `import {order} from "./order";\nimport {name} from "./first";\norder.push("second");\nexport const second = () => name;`,
        })).toEqual(["second,first", "named late"]);
    });

    test("fields and enums behave as in the bundled game", async () => {
        expect(await runResultOf({
            "main.ts": `import {Size} from "./size";\nclass Base { public constructor() { this.onCreate(); } protected onCreate(): void {} }\nclass Made extends Base { public declared!: number; public kept = 1; protected override onCreate(): void { this.declared = 2; } }\n${result("[new Made().declared, new Made().kept, Size.Large, Made.name]")}`,
            "size.ts": "export const enum Size { Small, Large }",
        })).toEqual([undefined, 1, 1, "Made"]);
    });

    test("what a browser cannot load is named with the file that asks for it", () => {
        expect(errorsOf({"main.ts": `import "left-pad";\nimport "fs";\nimport "./missing";\nimport "@jsengine/hosts/terminal";\nimport "@jsengine/engine/nowhere";\nimport "../outside";`, "../outside.ts": ""})).toEqual([
            `main.ts imports "left-pad", which is not a file of the project or a part of the engine; installed packages are not available in a browser`,
            `main.ts imports "fs", which is not a file of the project or a part of the engine; installed packages are not available in a browser`,
            `main.ts imports "./missing", which is not a file of the project or a part of the engine; installed packages are not available in a browser`,
            "main.ts: @jsengine/hosts/terminal does not run in a browser",
            "main.ts: @jsengine/engine/nowhere is not an engine entry point; import from the closest entry point instead: @jsengine/engine, @jsengine/engine/animation, @jsengine/engine/assets",
            `main.ts imports "../outside", which is outside the project`,
        ]);
    });

    test("syntax errors and awaiting outside a function are reported with their place", () => {
        const [syntaxError] = errorsOf({"main.ts": "export const fine = 1;\nexport const = 2;"});
        expect(syntaxError.includes("main.ts:2:14 ")).toBe(true);
        expect(errorsOf({"main.ts": "await Promise.resolve();"})[0].endsWith(TOP_LEVEL_AWAIT_ERROR)).toBe(true);
        expect(errorsOf({"main.ts": "export const run = async () => await Promise.resolve();\nexport class A { async b() { for await (const c of []) void c; } }"})).toEqual([]);
    });

    test("a place in the linked code maps back to the script it came from", () => {
        const code = codeOf(projectOf({
            "main.ts": `import {fail} from "./deep/fail";\nimport settings from "./settings.json";\n\nfail(settings);\n`,
            "settings.json": `{\n"a": 1}`,
            "deep/fail.ts": `// one\n\nexport function fail(value: unknown): never {\n    throw new Error("marked place" + String(value));\n}\n`,
            "unused.ts": "",
        }).link());
        const map = SourceMap.parse(inlineSourceMapText(code)!)!, lines = code.split("\n");
        const placeOf = (text: string) => {
            const line = lines.findIndex(each => each.includes(text) && !each.startsWith("//#")), found = map.originalPosition(line + 1, lines[line].indexOf(text) + 1);
            return `${found?.source}:${found?.line}`;
        };
        expect(placeOf("\"marked place\"")).toBe("/project/deep/fail.ts:4");
        expect(placeOf("(0, fail_1.fail)")).toBe("/project/main.ts:4");
    });

    test("a file of very many lines is linked", () => {
        const numbers = `[${Array<string>(MANY_LINES).fill("1").join(",\n")}]`;
        expect(codeOf(projectOf({"main.ts": "import numbers from \"./numbers.json\"; numbers.length;", "numbers.json": numbers}).link()).includes(numbers)).toBe(true);
    });

    test("only a changed script is compiled again", () => {
        const {fileSystem, link} = projectOf({"main.ts": `import {a} from "./a";\nexport const b = a;`, "a.ts": "export const a = 1;"});
        const before = codeOf(link());
        expect(codeOf(link())).toBe(before);
        fileSystem.writeText("/project/a.ts", "export const a = 2;");
        expect(codeOf(link()).includes("exports.a = 2;")).toBe(true);
    });
});
