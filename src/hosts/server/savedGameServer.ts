import {resolve} from "path";
import type {World} from "../../engine/core";
import type {RunningLocalGameServer, ServedWorldStart} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import type {Platform} from "../../engine/platform";
import {isSavedWorldNotOpened, SavedWorldPlace, savedWorldReady} from "../../engine/savedWorlds";
import type {SavedWorld, SavedWorldStore} from "../../engine/savedWorlds";
import {SAVING_NEEDS_BUN} from "./savingNeedsBun";
import {SqliteSavedWorldStore} from "./sqliteSavedWorldStore";

export const SAVED_WORLD_VARIABLE = "JSENGINE_SAVED_WORLD";

const LAST_SAVE_MS = 4000;
const CLOSE_FRAMES_SENT_MS = 100;
const SAVED_EXIT_CODE = 0;
const UNSAVED_EXIT_CODE = 1;
const STOP_SIGNAL = "SIGTERM";
const INTERRUPT_SIGNAL = "SIGINT";

function storeWithoutBun(folder: string): SavedWorldStore {
    const refuse = (): Promise<never> => Promise.reject(new Error(SAVING_NEEDS_BUN));
    return {location: folder, problemOrNone: undefined, load: refuse, save: refuse, close: () => Promise.resolve()};
}

export function keepWorldInFolder(world: World, folderOrNone: string | undefined): void {
    if (folderOrNone === undefined || folderOrNone === "") return;
    const folder = resolve(folderOrNone);
    world.resources.insert(new SavedWorldPlace((typeof JSENGINE_HAS_BUN === "undefined" || JSENGINE_HAS_BUN) && hasFeature("bun") ? new SqliteSavedWorldStore(folder) : storeWithoutBun(folder)));
}

export async function startWithSavedWorld(world: World, start: ServedWorldStart): Promise<void> {
    const hasPlace = world.resources.tryGet(SavedWorldPlace) !== undefined;
    await start(world);
    const savedWorld = await savedWorldReady(world);
    if (savedWorld === undefined) {
        if (hasPlace) console.warn(`${SAVED_WORLD_VARIABLE} is set, but this game saves no world.`);
    } else if (hasPlace) console.log(`The world is saved in ${savedWorld.location}.`);
    else console.warn(`The world is only in memory and is gone when the server stops. Name a folder in ${SAVED_WORLD_VARIABLE} to keep it.`);
}

export function exitWhenNotOpened(error: unknown): never {
    if (isSavedWorldNotOpened(error)) process.exit(UNSAVED_EXIT_CODE);
    throw error;
}

export async function saveAndStop(server: RunningLocalGameServer, savedWorldOrNone: SavedWorld | undefined): Promise<boolean> {
    const saving = savedWorldOrNone?.close(LAST_SAVE_MS), closeFramesSent = new Promise(sent => void setTimeout(sent, CLOSE_FRAMES_SENT_MS));
    server.stop();
    const status = await saving;
    await closeFramesSent;
    if (status === undefined) return true;
    const isSaved = status.failureOrNone === undefined && status.waitingRecords === 0;
    if (isSaved) console.log("The world was saved.");
    else console.error(`THE LAST CHANGES TO THE WORLD WERE NOT SAVED (${status.waitingRecords} records): ${status.failureOrNone ?? "there was no time left"}`);
    return isSaved;
}

export function stopWithProcess(platform: Platform, server: RunningLocalGameServer, savedWorldOrNone: SavedWorld | undefined): void {
    platform.holdQuitUntil?.(async () => {
        const isSaved = await saveAndStop(server, savedWorldOrNone);
        if (savedWorldOrNone !== undefined) process.exit(isSaved ? SAVED_EXIT_CODE : UNSAVED_EXIT_CODE);
    });
    if (savedWorldOrNone !== undefined) process.once(INTERRUPT_SIGNAL, () => process.kill(process.pid, STOP_SIGNAL));
}
