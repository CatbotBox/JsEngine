import {mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../engine/testing/harness";
import {errorText} from "../engine/debugging/errorText";
import {buildEditorWorker} from "./build/editorBuild";
import {writeGeneratedFiles} from "./generate/generatedFiles";
import {ProjectReach} from "./projectReach";
import {REPO_ROOT} from "./repoPaths";
import {LinkedFolder} from "./testing/linkedFolder";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "./testing/projectFixture";

const AWAY_PREFIX = "jsengine-away-";
const AWAY_VALUE = "value-of-another-folder";
const BUILD_TIMEOUT_MS = 60_000;
const LINKED_PATHS: readonly string[] = ["assets/key.json", "assets/folder", "scenes/deep/level.scene.json", "generated/kept.asset.json"];

const generate = (folder: string) => writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST);

let away = "", project: ProjectFixture;

function linkInProject(path: string, target: string): void {
    const link = join(project.folder, path);
    mkdirSync(dirname(link), {recursive: true});
    symlinkSync(target, link);
}

function problemsOf(work: () => unknown): string {
    try {
        work();
        return "";
    } catch (error) {
        return [errorText(error), ...(error as {details?: readonly string[]}).details ?? []].join("\n");
    }
}

beforeEach(() => {
    away = realpathSync(mkdtempSync(join(tmpdir(), AWAY_PREFIX)));
    writeFileSync(join(away, "away.ts"), `export const AWAY = "${AWAY_VALUE}" as const;\n`);
    writeFileSync(join(away, "away.json"), AWAY_VALUE);
    writeFileSync(join(away, "away.txt"), AWAY_VALUE);
    project = new ProjectFixture({"scripts/own.ts": "export const OWN = 1;\n"});
});

afterEach(() => {
    project.dispose();
    rmSync(away, {recursive: true, force: true});
});

describe("what the code of a project reaches", () => {
    test("is the project under every name, its packages, those of the folders above and the engine", () => {
        const link = new LinkedFolder(project.folder);
        try {
            const reach = new ProjectReach(link.path), real = realpathSync(project.folder);
            mkdirSync(join(away, "node_modules", "pack"), {recursive: true});
            mkdirSync(join(away, "game"));
            const below = new ProjectReach(join(away, "game"));
            const held = [join(real, "scripts/own.ts"), join(link.path, "scripts/own.ts"), join(REPO_ROOT, "src/engine/core/index.ts"), join(REPO_ROOT, "node_modules/typescript/lib/lib.d.ts")];
            expect(held.map(path => reach.holds(path))).toEqual([true, true, true, true]);
            expect([below.holds(join(away, "node_modules/pack/index.js")), below.holds(join(away, "away.ts"))]).toEqual([true, false]);
        } finally {
            link.dispose();
        }
    });

    test("is no folder beside the project, no folder of the engine's checkout beside its code, and nothing of git's", () => {
        const reach = new ProjectReach(project.folder);
        const others = [`${project.folder}-other/a.ts`, dirname(project.folder), join(away, "away.ts"), join(REPO_ROOT, "dist/web/index.html"), join(REPO_ROOT, "package.json"), join(project.folder, ".git/config"), join(project.folder, "sub/.GIT/config")];
        expect(others.filter(path => reach.holds(path))).toEqual([]);
    });
});

describe("generating a project's files", () => {
    test("refuses types and values of a file that is not the project's, and shows nothing of it", () => {
        for (const code of [`import type {AWAY} from "${away}/away";\nexport type Mine = typeof AWAY;\n`, `/// <reference path="${away}/away.ts" />\nexport const OWN = 1;\n`, `export * from "${away}/away";\n`]) {
            project.write("scripts/reader.ts", code);
            const said = problemsOf(() => generate(project.folder));
            expect([code, said.includes("away.ts is not a file of the project"), said.includes(AWAY_VALUE)]).toEqual([code, true, false]);
        }
    });

    test("refuses links that lead out of the project, and names each of them", () => {
        for (const path of LINKED_PATHS) linkInProject(path, path.includes(".") ? join(away, "away.json") : away);
        const said = problemsOf(() => generate(project.folder));
        expect([LINKED_PATHS.filter(path => !said.includes(path)), said.includes("has links that lead out of it"), said.includes(AWAY_VALUE)]).toEqual([[], true, false]);
    });

    test("refuses a link into git's folder", () => {
        project.write(".git/config", AWAY_VALUE);
        linkInProject("assets/settings.json", join(project.folder, ".git/config"));
        expect(problemsOf(() => generate(project.folder)).includes("assets/settings.json")).toBe(true);
    });

    test("keeps links inside the project, links into the engine and the links of installed packages", () => {
        linkInProject("scripts/again.ts", join(project.folder, "scripts/own.ts"));
        linkInProject("engine", join(REPO_ROOT, "src/engine"));
        linkInProject("node_modules/pack", away);
        expect(problemsOf(() => generate(project.folder))).toBe("");
    });
});

describe("the editor's build of a project", () => {
    test("fails when the game's code reads another file of the computer, and names it", async () => {
        project.write("scripts/reader.ts", `import {System} from "@jsengine/engine/core";\nimport text from "${away}/away.txt" with {type: "text"};\nexport class Reader extends System {\n    public onUpdate(): void {\n        console.log(text);\n    }\n}\n`);
        const report = await buildEditorWorker(project.folder, {target: "web", backend: "pixels"}, generate);
        const said = report.ok ? "" : report.errors.join("\n");
        expect([report.ok, said.includes("is not a file of the project"), said.includes(AWAY_VALUE)]).toEqual([false, true, false]);
    }, BUILD_TIMEOUT_MS);

    test("leaves out editor extensions that read another file of the computer, and says why", async () => {
        project.write("jsengine.project.json", JSON.stringify({name: "Fixture", editorExtensions: "editor/extensions.ts"}));
        project.write("editor/extensions.ts", `import text from "${away}/away.txt" with {type: "text"};\nexport function registerEditorExtensions(): void {\n    console.log(text);\n}\n`);
        const report = await buildEditorWorker(project.folder, {target: "web", backend: "pixels"}, generate);
        const said = report.ok ? report.warnings.join("\n") : report.errors.join("\n");
        expect([report.ok && report.editorExtensionsPath === undefined, said.includes("is not a file of the project"), said.includes(AWAY_VALUE)]).toEqual([true, true, false]);
    }, BUILD_TIMEOUT_MS);
});
