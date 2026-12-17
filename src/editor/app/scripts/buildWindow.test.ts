import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {ProjectTarget} from "@jsengine/engine/project";
import {UiText} from "@jsengine/engine/ui";
import type {ProjectServerServices} from "../../model/projectServerServices";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import type {TargetReportResult} from "../../project/projectServerApi";
import {EditorAppBuildWindowSystem} from "./buildWindow";
import {DialogTestWorld} from "./dialogTestWorld";

const MANIFEST = JSON.stringify({name: "Fixture", targets: {web: {}, window: {}}});
const FILES = {rootLabel: "fixture", list: () => Promise.resolve([]), readText: () => Promise.resolve(MANIFEST)} as unknown as ProjectFileSystem;

function passing(target: ProjectTarget): TargetReportResult {
    return {report: {ok: true, target, bundles: [{bundle: `${target}.js`, target, modules: 5, problems: []}], errors: []}, output: ["bundled"]};
}

describe("EditorAppBuildWindowSystem (File > Build… in the editor app)", () => {
    let app: DialogTestWorld;
    let requested: string[];

    beforeEach(async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppBuildWindowSystem]);
        requested = [];
        const services: ProjectServerServices = {
            path: "/repo/fixture",
            name: "Fixture",
            buildUnavailableReason: undefined,
            generate: () => Promise.reject(new Error("not used")),
            targetReport: async target => {
                requested.push(`build ${target}`);
                return passing(target);
            },
            packageProject: async () => {
                requested.push("package");
                return {ok: true, output: []};
            },
            blueprintReport: () => Promise.reject(new Error("not used")),
            editorSettings: () => Promise.reject(new Error("not used")),
            updateEditorSettings: () => Promise.reject(new Error("not used")),
        };
        app.session.services = services;
        await app.openWorkspace(FILES);
        expect(app.project.commands.file.build.runAlone()).toBe(true);
        await app.settle();
    });

    afterEach(() => app.dispose());

    function status(target: ProjectTarget): string {
        return app.component(app.named(`build.${target}Status`), UiText).text;
    }

    test("lists the manifest's targets with their state; undeclared targets stay hidden", () => {
        const shown = (target: ProjectTarget) => app.world.entityManager.isEnabled(app.named(`build.${target}`));
        expect([shown("web"), shown("window"), shown("terminal")]).toEqual([true, true, false]);
        expect([status("web"), status("window")]).toEqual(["Not built yet", "Not built yet"]);
    });

    test("Build and Package run through the project server, show the result and log to the console", async () => {
        await app.click(app.named("build.webBuild"));
        await app.settle();
        await app.click(app.named("build.windowPackage"));
        await app.settle();
        expect(requested).toEqual(["build web", "package"]);
        expect([status("web"), status("window")]).toEqual(["features OK: 1 bundle(s), 5 modules", "Not built yet; Packaged"]);
        const logged = app.project.console.log.entries.map(entry => entry.text);
        expect(logged.includes("jsengine build --target web: features OK: 1 bundle(s), 5 modules")).toBe(true);
        await app.click(app.named("build.close"));
        expect(app.modalCount).toBe(0);
    });
});
