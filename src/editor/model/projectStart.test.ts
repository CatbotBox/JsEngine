import {describe, expect, test} from "../../engine/testing/harness";
import {FOLDER_PATH_NEEDED, PAIRING_CODE_NEEDED, ProjectStart} from "./projectStart";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "./projectStart";

const NOW_MS = 1000;
const SHARED_ORIGIN = "http://192.168.1.20:8090";
const CODE = "ABCD-EFGH-JKMN";

class AnsweringOpener implements ProjectOpener {
    public readonly asked: string[] = [];
    public readonly codes: (string | undefined)[] = [];

    public constructor(private readonly _probe: ProjectServerProbe) {
    }

    public open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening> {
        this.asked.push(projectPath);
        this.codes.push(pairingCodeOrNone);
        return new Promise(() => undefined);
    }

    public probe(): Promise<ProjectServerProbe> {
        return Promise.resolve(this._probe);
    }
}

async function settled(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

describe("ProjectStart (the start screen's open flow over the shared recent projects)", () => {
    test("an empty path or pairing code asks for one and opens nothing, and a second open waits for the first", async () => {
        const start = new ProjectStart(undefined, () => NOW_MS);
        const opener = new AnsweringOpener({kind: "local"});
        await start.open("   ", opener);
        expect([start.phase, start.problem]).toEqual(["choosing", FOLDER_PATH_NEEDED]);
        await start.pair("  ", opener);
        expect([start.problem, opener.asked]).toEqual([PAIRING_CODE_NEEDED, []]);
        void start.open("  demo/2d ", opener);
        await start.open("demo/3d", opener);
        expect([start.phase, opener.asked]).toEqual(["opening", ["demo/2d"]]);
    });

    test("without a launched project a shared server opens at once, passing the launch's pairing code; a local one waits", async () => {
        const start = new ProjectStart(undefined, () => NOW_MS), shared = new AnsweringOpener({kind: "shared", label: SHARED_ORIGIN}), local = new AnsweringOpener({kind: "local"});
        await start.begin("", CODE, local);
        expect([local.asked, start.phase]).toEqual([[], "choosing"]);
        void start.begin("", CODE, shared);
        await settled();
        expect([shared.asked, shared.codes, start.screenShown]).toEqual([[SHARED_ORIGIN], [CODE], false]);
    });
});
