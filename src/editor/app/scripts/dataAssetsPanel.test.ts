import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {ScreenSize} from "@jsengine/engine/rendering";
import {UiInteractable, UiRect, UiText} from "@jsengine/engine/ui";
import {DataAssetsTestWorld, SPEED, TUNING, TUNING_PATH} from "./dataAssetsTestHarness";

const TUNING_FILE = "tuning.asset.json";
const LIST_WIDTH = 32;
const WIDE_WIDTH = 100;
const NARROW_WIDTH = 30;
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

    test("the list sits beside the details, and above them in a panel too narrow for both", async () => {
        const app = await opened(), list = app.entity("assetsList"), details = app.entity("assetsDetails");
        const rectOf = (entity: Entity) => app.component(entity, UiRect), wide = [rectOf(list), rectOf(details)].map(({x, y, width}) => ({x, y, width}));
        expect([wide[0].width, wide[1].x > wide[0].x + wide[0].width, wide[1].y === wide[0].y]).toEqual([LIST_WIDTH, true, true]);
        const setWidth = async (width: number) => {
            new EntityQuery(app.world, [ScreenSize]).stream({write: {screenSize: ScreenSize}}).consume(({screenSize}) => {
                screenSize.x = width;
            });
            await app.settle();
            await app.settle();
        };
        await setWidth(NARROW_WIDTH);
        expect([rectOf(list).width, rectOf(details).width, rectOf(details).x, rectOf(details).y >= rectOf(list).y + rectOf(list).height]).toEqual([NARROW_WIDTH, NARROW_WIDTH, rectOf(list).x, true]);
        await setWidth(WIDE_WIDTH);
        expect([rectOf(list), rectOf(details)].map(({x, y, width}) => ({x, y, width}))).toEqual(wide);
    });

    test("closing the project empties the panel", async () => {
        const app = await selectedTuning();
        app.project.close();
        await app.settle();
        expect([app.rowNames(), app.component(app.entity("assetsNote"), UiText).text, app.state.details]).toEqual([[], "", []]);
        expect(app.component(app.entity("assetsSave"), UiInteractable).disabled).toBe(true);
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
