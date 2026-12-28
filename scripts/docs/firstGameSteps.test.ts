import {spawnSync} from "child_process";
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from "fs";
import {join, resolve} from "path";
import {expect, test} from "../../src/engine/testing/harness";
import {parseMarkdown} from "../../src/engine/markdown";
import type {MarkdownBlock} from "../../src/engine/markdown";
import {DOCS_FOLDER} from "./exampleRun";

const REPOSITORY = resolve(DOCS_FOLDER, "..");
const PAGE = join(DOCS_FOLDER, "start", "first-game.md");
const EXAMPLE = join(DOCS_FOLDER, "examples", "first-game");
const SCRATCH_PARENT = join(REPOSITORY, "dist");
const PROJECT_IN_PAGE = "../my-game";
const SCENE = join("scenes", "main.scene.json");
const CLI = "bun run jsengine ";
const PROJECT_CHANGE = /^bun run jsengine (new|data) /;
const GENERATE = "bun run jsengine generate --project ../my-game";
const SKIPPING_GENERATION = " --no-generate";
const SHELL = "sh";
const STEPS_TIMEOUT_MS = 180_000;

interface SceneFile {
    readonly entities: readonly unknown[];
}

function projectChanges(blocks: readonly MarkdownBlock[]): readonly string[] {
    return blocks.flatMap(block => block.kind === "code" && block.language === SHELL ? block.text.split("\n") : []).filter(line => PROJECT_CHANGE.test(line));
}

function entitiesOf(project: string): readonly unknown[] {
    return (JSON.parse(readFileSync(join(project, SCENE), "utf8")) as SceneFile).entities;
}

function run(line: string, project: string, options = ""): void {
    const command = line.replace(CLI, "bun src/toolchain/cli.ts ").replace(PROJECT_IN_PAGE, project) + options;
    const {status, stderr} = spawnSync(SHELL, ["-c", command], {cwd: REPOSITORY, encoding: "utf8"});
    expect(`${line}\n${status}\n${status === 0 ? "" : stderr}`).toBe(`${line}\n0\n`);
}

test("the commands of the first page make the finished example", () => {
    mkdirSync(SCRATCH_PARENT, {recursive: true});
    const scratch = mkdtempSync(join(SCRATCH_PARENT, "first-game-steps-")), project = join(scratch, "my-game");
    try {
        const [makeProject, ...changes] = projectChanges(parseMarkdown(readFileSync(PAGE, "utf8")));
        run(makeProject, project);
        cpSync(join(EXAMPLE, "scripts"), join(project, "scripts"), {recursive: true});
        run(GENERATE, project);
        for (const change of changes) run(change, project, SKIPPING_GENERATION);
        expect(entitiesOf(project)).toEqual(entitiesOf(EXAMPLE));
    } finally {
        rmSync(scratch, {recursive: true, force: true});
    }
}, STEPS_TIMEOUT_MS);
