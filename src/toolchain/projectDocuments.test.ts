import {afterEach, beforeEach, describe, expect, test} from "../engine/testing/harness";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join, relative} from "path";
import {PROJECT_MANIFEST_FILE} from "../engine/project/projectManifest";
import {DISK_FILE_SYSTEM} from "./files/diskFileSystem";
import {projectFilesStamp} from "./blueprints/blueprintReportCatalog";
import {discoverProjectFiles} from "./generate/projectSources";
import {documentPathsUnder} from "./projectDocuments";
import {slashed} from "./repoPaths";

const INNER = "games/inner";

describe("the files of a project", () => {
    let folder: string;

    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-inner-project-"));
        for (const path of [PROJECT_MANIFEST_FILE, "scenes/main.scene.json", "scripts/main.ts", "games/list.asset.json", "games/list.ts"]) write(path);
        for (const path of ["scenes/inner.scene.json", "scripts/inner.ts"]) write(`${INNER}/${path}`);
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    function write(path: string, text: string = ""): void {
        mkdirSync(dirname(join(folder, path)), {recursive: true});
        writeFileSync(join(folder, path), text);
    }

    function sources(): string[] {
        return discoverProjectFiles(folder, DISK_FILE_SYSTEM).map(path => slashed(relative(folder, path)));
    }

    test("are those of its subfolders too, but not those of another project in one", () => {
        expect(documentPathsUnder(folder)).toEqual(["games/inner/scenes/inner.scene.json", "games/list.asset.json", "scenes/main.scene.json"]);
        expect(sources()).toEqual(["games/inner/scripts/inner.ts", "games/list.ts", "scripts/main.ts"]);
        write(`${INNER}/${PROJECT_MANIFEST_FILE}`);
        expect(documentPathsUnder(folder)).toEqual(["games/list.asset.json", "scenes/main.scene.json"]);
        expect(sources()).toEqual(["games/list.ts", "scripts/main.ts"]);
        expect(documentPathsUnder(join(folder, INNER))).toEqual(["scenes/inner.scene.json"]);
    });

    test("decide alone whether the project changed", () => {
        write(`${INNER}/${PROJECT_MANIFEST_FILE}`);
        const before = projectFilesStamp(folder);
        write(`${INNER}/scripts/inner.ts`, "changed");
        expect(projectFilesStamp(folder)).toBe(before);
        write("scripts/main.ts", "changed");
        expect(projectFilesStamp(folder) === before).toBe(false);
    });
});
