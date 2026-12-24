import {appendFileSync} from "fs";
import {join} from "path";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {MemoryPlatform} from "../../src/engine/testing";
import {Key, NO_MODIFIERS} from "../../src/engine/input";
import type {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {ProjectServer} from "../../src/editor/desktop";
import {writeNewProject} from "../../src/toolchain/newProject/newProjectFolder";
import {createBuildingProjectServer, ServedProjectSession, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

const FIXTURE_PREFIX = "starterMenuReload-";
const PROJECT_NAME = "Menu reload";
const EDITED_SCRIPT = join("scripts", "playerMovement.ts");
const SCRIPT_CHANGE = "\nexport const CHANGED_SCRIPT = true;\n";
const RELOADED_LINE = "info: Reloaded the game code";
const TITLE = "titleMenu";
const PAUSE = "pauseMenu";
const SETTINGS = "settingsMenu";
const BACKEND = "pixels";
const OPEN_TIMEOUT_MS = 120_000;
const RELOAD_TIMEOUT_MS = 120_000;
const MENU_TIMEOUT_MS = 20_000;
const SETTLE_TICKS = 20;

interface PlayedStarter {
    readonly session: ProjectWorldSession;
    readonly reload: () => Promise<boolean>;
}

async function openMenus(session: ProjectWorldSession): Promise<string> {
    const {entities} = await session.request({op: "listEntities"});
    return entities.filter(({name, parent}) => parent === null && (name === TITLE || name === PAUSE || name === SETTINGS)).map(({name}) => name).sort().join(" ");
}

async function ticksPass(session: ProjectWorldSession): Promise<void> {
    const ticks = async (): Promise<number> => (await session.request({op: "getTickStats"})).gameplayTicks;
    const target = await ticks() + SETTLE_TICKS;
    await waitUntil(async () => await ticks() >= target, MENU_TIMEOUT_MS);
}

async function press(session: ProjectWorldSession, key: Key): Promise<void> {
    session.sendInput([{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}]);
    await ticksPass(session);
}

async function verify({session, reload}: PlayedStarter): Promise<void> {
    await session.request({op: "setMode", mode: "play"});
    await ticksPass(session);
    expect(await openMenus(session) === TITLE, `Play opens the title menu once (${await openMenus(session)})`);
    const {length} = (await session.request({op: "listEntities"})).entities;
    expect(await reload(), "changed code is loaded while the title menu is open");
    await ticksPass(session);
    const after = (await session.request({op: "listEntities"})).entities.length;
    expect(await openMenus(session) === TITLE && after === length, `the title menu is there once after it, with as many entities as before (${await openMenus(session)}; ${length} -> ${after})`);
    await press(session, Key.Enter);
    expect(await openMenus(session) === "", `PLAY closes it (${await openMenus(session)})`);
    expect(await reload(), "changed code is loaded during the game");
    await ticksPass(session);
    expect(await openMenus(session) === "", `the game goes on without a menu (${await openMenus(session)})`);
    await press(session, Key.P);
    await press(session, Key.Down);
    await press(session, Key.Enter);
    expect(await openMenus(session) === `${PAUSE} ${SETTINGS}`, `P opens the pause menu, and its settings over it (${await openMenus(session)})`);
    expect(await reload(), "changed code is loaded while the settings are open");
    await ticksPass(session);
    expect(await openMenus(session) === PAUSE, `the pause menu is there once after it (${await openMenus(session)})`);
    await press(session, Key.Enter);
    expect(await openMenus(session) === "", `RESUME closes it (${await openMenus(session)})`);
    await session.request({op: "setMode", mode: "edit"});
    await session.request({op: "setMode", mode: "play"});
    await ticksPass(session);
    expect(await openMenus(session) === TITLE, `the next Play opens the title menu again (${await openMenus(session)})`);
}

async function playStarter(server: ProjectServer, folder: string): Promise<void> {
    const {project} = new InspectorTestWorld(new MemoryPlatform());
    const served = new ServedProjectSession(server, folder, BACKEND, project), {session, lines} = served;
    const reloads = (): number => lines.filter(line => line.startsWith(RELOADED_LINE)).length;
    try {
        await session.open();
        await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, OPEN_TIMEOUT_MS);
        await verify({session, reload: () => {
            const before = reloads();
            appendFileSync(join(folder, EDITED_SCRIPT), SCRIPT_CHANGE.replace("CHANGED_SCRIPT", `CHANGED_SCRIPT_${before}`));
            return waitUntil(() => reloads() > before, RELOAD_TIMEOUT_MS);
        }});
        expect(served.problems().length === 0, `nothing went wrong on the way (${served.problems().join(" | ")})`);
    } finally {
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const fill = (folder: string): void => void writeNewProject({folder, name: PROJECT_NAME, template: "2d"});
    await withServedProject({prefix: FIXTURE_PREFIX, label: "starter menu reload", fill}, createBuildingProjectServer(), playStarter);
    finishTest("starter menu reload");
}

void main();
