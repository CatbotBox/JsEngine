import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UI_INPUT_SYSTEMS} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ServerTrouble} from "../../model/projectServerReturn";
import {serverTroubleText} from "../../model/serverTrouble";
import {loadAppPanel} from "./appPanelLoading";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppCommandButton, EditorAppServerTroubleNotice, EditorAppServerTroublePairing, EditorAppServerTroubleText} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppServerTroubleNoticeSystem} from "./serverTroubleNotice";
import {EditorAppToolbarSystem} from "./toolbar";

const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 5;
const CODE = "ABCD-EFGH-JKMN";
const COMMAND_FIELDS = [{key: "command", kind: "string" as const, nullable: false}];
const SCHEMAS = [
    ...[EditorAppServerTroubleNotice, EditorAppServerTroubleText, EditorAppServerTroublePairing].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []})),
    {kind: "component" as const, ctor: EditorAppCommandButton, name: EditorAppCommandButton.name, fields: COMMAND_FIELDS},
];

describe("the editor app's notice for a project server that is away or asks for a new pairing code", () => {
    let ui: AppUiTestWorld;
    let project: EditorAppProject;
    let session: FakeProjectWorldSession;
    let named: ReadonlyMap<string, Entity>;

    beforeEach(async () => {
        ui = new AppUiTestWorld(new World({platform: new MemoryPlatform()}));
        createSystems(ui.world, [...UI_INPUT_SYSTEMS, EditorAppToolbarSystem, EditorAppServerTroubleNoticeSystem]);
        named = loadAppPanel(ui.world, {panelName: "serverTroubleNotice", schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT});
        ui.world.entityManager.addComponent(named.get("serverTroubleNotice")!, new EditorAppServerTroubleNotice());
        project = ui.world.resources.getOrCreate(EditorAppProject);
        project.session = session = new FakeProjectWorldSession("cells");
        await ui.settle();
    });

    afterEach(() => project.dispose());

    async function shownFor(trouble: ServerTrouble | undefined): Promise<readonly [notice: boolean, pairing: boolean]> {
        session.serverTrouble = trouble;
        await ui.settle();
        const shown = (name: string): boolean => ui.world.entityManager.isEnabled(named.get(name)!);
        return [shown("serverTroubleNotice"), shown("serverTroublePairing")];
    }

    test("it is there only while something is wrong, says what, and offers the pairing code only when one is asked for", async () => {
        expect((await shownFor(undefined))[0]).toBe(false);
        expect([await shownFor("away"), ui.shownTexts().some(text => serverTroubleText("away").startsWith(text) && text.length > 0)]).toEqual([[true, false], true]);
        expect(await shownFor("otherProject")).toEqual([true, false]);
        expect(await shownFor("unpaired")).toEqual([true, true]);
        expect(await shownFor("sharingEnded")).toEqual([true, true]);
        expect((await shownFor(undefined))[0]).toBe(false);
    });

    test("its button asks for the code and hands it to the session", async () => {
        await shownFor("unpaired");
        await ui.click(named.get("serverTroublePairing")!);
        expect(project.prompts.pending.length).toBe(1);
        project.prompts.pending[0].answer(CODE);
        await ui.settle();
        expect(session.typedCodes).toEqual([CODE]);
    });
});
