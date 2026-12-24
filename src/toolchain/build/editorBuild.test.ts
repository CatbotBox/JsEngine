import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {sceneText} from "../../engine/testing/sceneDocuments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {LinkedFolder} from "../testing/linkedFolder";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../testing/projectFixture";
import {buildEditorWorker} from "./editorBuild";
import {describeBuildErrors} from "./editorBuildErrors";

const BUILD_TIMEOUT_MS = 120_000;

describe("editor build errors", () => {
    test("an entry that does not export startProject names the entry and the export", () => {
        const projectFolder = join(process.cwd(), "demo", "game");
        const editorMain = join(projectFolder, "generated", "main.editor-pixels.worker.ts");
        const described = describeBuildErrors([
            {message: `No matching export in "demo/game/src/game.ts" for import "startProject"`, file: editorMain, line: 2, column: 9},
            {message: `Could not resolve: "./missing"`, file: join(projectFolder, "src", "game.ts"), line: 3, column: 20},
        ], {folder: projectFolder, entry: "src/game.ts", editorMain});
        expect(described).toEqual([
            "entry src/game.ts does not export startProject",
            `src/game.ts:3:20: Could not resolve: "./missing"`,
        ]);
    });

    test("an error in a project reached through a link names the file inside the project", async () => {
        const project = new ProjectFixture({
            "scenes/main.scene.json": sceneText({name: "Page", components: {}}),
            "scripts/reader.ts": `import {System} from "@jsengine/engine/core";\nimport "./missing";\nexport class Reader extends System {\n    public onUpdate(): void {\n    }\n}\n`,
        });
        const link = new LinkedFolder(project.folder);
        try {
            const report = await buildEditorWorker(link.path, {target: "web", backend: "pixels"}, folder => writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST));
            expect(report.ok ? [] : report.errors).toEqual([`scripts/reader.ts:2:8: Could not resolve: "./missing"`]);
        } finally {
            link.dispose();
            project.dispose();
        }
    }, BUILD_TIMEOUT_MS);
});
