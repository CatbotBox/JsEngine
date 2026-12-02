import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UiInteractable, UiText} from "@jsengine/engine/ui";
import {DataAssetsTestWorld, SPEED, TUNING, TUNING_PATH} from "./dataAssetsTestHarness";

const TUNING_FILE = "tuning.asset.json";
const DIRTY_TUNING_FILE = `${TUNING_FILE} *`;

const worlds: DataAssetsTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function opened(): Promise<DataAssetsTestWorld> {
    const app = new DataAssetsTestWorld(new MemoryPlatform());
    worlds.push(app);
    await app.open();
    return app;
}

async function selectedTuning(): Promise<DataAssetsTestWorld> {
    const app = await opened();
    await app.click(app.rowOf(TUNING_FILE)!);
    await app.settle();
    await app.settle();
    return app;
}

function savedSpeed(app: DataAssetsTestWorld): unknown {
    return JSON.parse(app.files.text(TUNING_PATH)!).fields[SPEED];
}

describe("the editor app's Data Assets panel", () => {
    test("lists the project's data assets under their type", async () => {
        const app = await opened();
        expect(app.rowNames()).toEqual([TUNING, TUNING_FILE]);
    });

    test("a clicked data asset opens as a draft drawn by the Inspector's drawers; an edit marks it dirty until Save writes the file", async () => {
        const app = await selectedTuning();
        const panel = app.project.dataAssets!;
        expect(panel.selectedPath).toBe(TUNING_PATH);
        expect(app.state.form.valuesOf(TUNING, SPEED)).toEqual([2]);
        await app.typeAndSubmit(app.widgetOf(app.state.form.bindingOf(TUNING, SPEED)), "6");
        await app.settle();
        expect([panel.dirty, app.component(app.entity("assetsNote"), UiText).text, app.rowNames()[1]]).toEqual([true, `${TUNING_PATH} *`, DIRTY_TUNING_FILE]);
        expect(app.component(app.entity("assetsSave"), UiInteractable).disabled).toBe(false);
        expect(savedSpeed(app)).toBe(2);
        await app.click(app.entity("assetsSave"));
        await app.settle();
        expect([savedSpeed(app), panel.dirty, app.rowNames()[1]]).toEqual([6, false, TUNING_FILE]);
    });

    test("Revert drops the edits and loads the file again", async () => {
        const app = await selectedTuning();
        await app.typeAndSubmit(app.widgetOf(app.state.form.bindingOf(TUNING, SPEED)), "8");
        await app.settle();
        await app.click(app.entity("assetsRevert"));
        await app.settle();
        await app.settle();
        expect([app.project.dataAssets!.dirty, app.state.form.valuesOf(TUNING, SPEED)]).toEqual([false, [2]]);
    });

    test("Ctrl+S saves the focused panel's data asset through File > Save", async () => {
        const app = await selectedTuning();
        await app.typeAndSubmit(app.widgetOf(app.state.form.bindingOf(TUNING, SPEED)), "4");
        await app.settle();
        app.project.ui.bind(app.world);
        expect(app.project.commands.file.save.runAlone()).toBe(true);
        await app.settle();
        expect(savedSpeed(app)).toBe(4);
    });
});
