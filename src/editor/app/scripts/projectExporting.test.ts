import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {ProjectServerServices} from "../../model/projectServerServices";
import {WEBSITE_BEING_MADE, WEBSITE_NEEDS_CODE, WEBSITE_ONLY_ON_WEBSITES} from "../../model/websiteExportTexts";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import {WebsiteStep} from "../../project/websiteExportApi";
import type {ExportedWebsite} from "../../project/websiteExportApi";
import {DialogTestWorld} from "./dialogTestWorld";

const FILES = {rootLabel: "fixture", list: () => Promise.resolve([]), readText: () => Promise.resolve("{}")} as unknown as ProjectFileSystem;
const ZIP = new Uint8Array([1, 2, 3]);

describe("File > Export Game as a Website", () => {
    let app: DialogTestWorld;
    let saved: string[];
    let finish: (website: ExportedWebsite) => void;

    beforeEach(async () => {
        app = new DialogTestWorld(new MemoryPlatform(), []);
        saved = [];
        app.project.hostFiles = {
            offered: true,
            pick: () => Promise.resolve(undefined),
            save: async (name, bytes) => void saved.push(`${name} ${bytes.length}`),
            keepStorage: () => Promise.resolve(true),
        };
        offer(onStep => {
            onStep(WebsiteStep.Code);
            return new Promise(done => finish = done);
        });
        await app.openWorkspace(FILES);
    });

    afterEach(() => app.dispose());

    function offer(exportWebsite: ProjectServerServices["exportWebsite"]): void {
        app.session.services = {path: "my-rock", name: "My Rock", exportWebsite} as unknown as ProjectServerServices;
    }

    function noticed(): readonly string[] {
        return app.project.console.log.entries.map(entry => entry.text);
    }

    test("saves the zip, tells what it leaves out and can be used again afterwards", async () => {
        const {exportWebsite} = app.project.commands.file;
        expect(exportWebsite.runAlone()).toBe(true);
        expect(exportWebsite.stateAlone().reason).toBe(WEBSITE_BEING_MADE);
        finish({zip: ZIP, warnings: ["Online scores are left out."]});
        await app.settle();
        expect(saved).toEqual(["my-rock-website.zip 3"]);
        expect(["Building My Rock as a website...", "Online scores are left out."].filter(text => !noticed().includes(text))).toEqual([]);
        expect(exportWebsite.stateAlone().reason).toBe(undefined);
    });

    test("shows each mistake with its place and saves nothing", async () => {
        app.project.commands.file.exportWebsite.runAlone();
        finish({errors: ["The game code did not build:", "scripts/a.ts:3 ';' expected."]});
        await app.settle();
        expect(noticed()[noticed().length - 1]).toBe("Could not export My Rock as a website:\nThe game code did not build:\nscripts/a.ts:3 ';' expected.");
        expect(saved).toEqual([]);
    });

    test("is offered only where the editor can do it, and only once the project's code may run", () => {
        const {file} = app.project.commands;
        expect(file.offersWebsite()).toBe(true);
        Object.assign(app.session, {withoutCode: true});
        expect(file.exportWebsite.stateAlone().reason).toBe(WEBSITE_NEEDS_CODE);
        offer(undefined);
        expect([file.offersWebsite(), file.exportWebsite.stateAlone().reason]).toEqual([false, WEBSITE_ONLY_ON_WEBSITES]);
    });
});
