import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UI_INPUT_SYSTEMS, UiInteractable} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {GAME_STOPPED_TEXT, NEW_CODE_WAITS_TEXT} from "../../model/worldTrouble";
import type {WorldTrouble} from "../../model/worldTrouble";
import {loadAppPanel} from "./appPanelLoading";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppCommandButton, EditorAppWorldTroubleNotice, EditorAppWorldTroubleText} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppToolbarSystem} from "./toolbar";
import {EditorAppWorldTroubleNoticeSystem} from "./worldTroubleNotice";

const SCREEN_WIDTH = 110;
const SCREEN_HEIGHT = 5;
const COMMAND_FIELDS = [{key: "command", kind: "string" as const, nullable: false}];
const SCHEMAS = [
    ...[EditorAppWorldTroubleNotice, EditorAppWorldTroubleText].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []})),
    {kind: "component" as const, ctor: EditorAppCommandButton, name: EditorAppCommandButton.name, fields: COMMAND_FIELDS},
];
const HANGS_WHILE_EDITING: WorldTrouble = {kind: "hangs", silentMs: 5_900, restartsItself: true, systemOrNone: undefined, newCodeWaits: false, noticeIsDue: true};
const HANGS_DURING_PLAY: WorldTrouble = {kind: "hangs", silentMs: 65_000, restartsItself: false, systemOrNone: "LoopingSystem", newCodeWaits: false, noticeIsDue: true};

describe("the editor app's notice for a game that hangs or stopped", () => {
    let ui: AppUiTestWorld;
    let project: EditorAppProject;
    let session: FakeProjectWorldSession;
    let named: ReadonlyMap<string, Entity>;
    let notice: Entity;

    beforeEach(async () => {
        ui = new AppUiTestWorld(new World({platform: new MemoryPlatform()}));
        createSystems(ui.world, [...UI_INPUT_SYSTEMS, EditorAppToolbarSystem, EditorAppWorldTroubleNoticeSystem]);
        named = loadAppPanel(ui.world, {panelName: "worldTroubleNotice", schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT});
        notice = named.get("worldTroubleNotice")!;
        ui.world.entityManager.addComponent(notice, new EditorAppWorldTroubleNotice());
        project = ui.world.resources.getOrCreate(EditorAppProject);
        project.session = session = new FakeProjectWorldSession("cells");
        await ui.settle();
    });

    afterEach(() => project.dispose());

    async function troubleIs(trouble: WorldTrouble | undefined): Promise<boolean> {
        session.trouble = trouble;
        await ui.settle();
        return ui.world.entityManager.isEnabled(notice);
    }

    test("it is there only while there is something to say, and says how long the game has been silent and what happens next", async () => {
        expect(await troubleIs(undefined)).toBe(false);
        expect([await troubleIs(HANGS_WHILE_EDITING), ui.shownTexts().some(text => text.includes("has not answered for 5 s. It is started again soon"))]).toEqual([true, true]);
        expect([await troubleIs(HANGS_DURING_PLAY), ui.shownTexts().includes("The game has not answered for 65 s, LoopingSystem is still running.")]).toEqual([true, true]);
        expect([await troubleIs({...HANGS_DURING_PLAY, newCodeWaits: true}), ui.shownTexts().some(text => text.endsWith(NEW_CODE_WAITS_TEXT))]).toEqual([true, true]);
        expect(await troubleIs({...HANGS_DURING_PLAY, noticeIsDue: false})).toBe(false);
        expect([await troubleIs({kind: "stopped"}), ui.shownTexts().includes(GAME_STOPPED_TEXT)]).toEqual([true, true]);
        expect(await troubleIs(undefined)).toBe(false);
    });

    test("its buttons restart the game or keep waiting; a stopped game has nothing to wait for", async () => {
        await troubleIs(HANGS_DURING_PLAY);
        const restart = named.get("worldTroubleRestart")!, keepWaiting = named.get("worldTroubleKeepWaiting")!;
        await ui.click(keepWaiting);
        expect([session.restarts, session.waits]).toEqual([0, 1]);
        await ui.click(restart);
        expect([session.restarts, session.waits]).toEqual([1, 1]);
        await troubleIs({kind: "stopped"});
        const disabled = (entity: Entity): boolean => ui.component(entity, UiInteractable).disabled;
        expect([disabled(restart), disabled(keepWaiting)]).toEqual([false, true]);
        await ui.click(restart);
        expect(session.restarts).toBe(2);
    });
});
