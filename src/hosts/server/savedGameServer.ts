import {resolve} from "path";
import type {World} from "../../engine/core";
import type {RunningLocalGameServer, ServedWorldStart} from "../../engine/network";
import {isSavedWorldNotOpened, SavedWorldPlace, savedWorldReady} from "../../engine/savedWorlds";
import type {SavedWorld} from "../../engine/savedWorlds";
import {SqliteSavedWorldStore} from "./sqliteSavedWorldStore";

export const SAVED_WORLD_VARIABLE = "JSENGINE_SAVED_WORLD";

const LAST_SAVE_MS = 4000;
const CLOSE_FRAMES_SENT_MS = 100;
const SAVED_EXIT_CODE = 0;
const UNSAVED_EXIT_CODE = 1;
const STOP_SIGNALS = ["SIGTERM", "SIGINT"] as const;

export function keepWorldInFolder(world: World, folderOrNone: string | undefined): void {
    if (folderOrNone !== undefined && folderOrNone !== "") world.resources.insert(new SavedWorldPlace(new SqliteSavedWorldStore(resolve(folderOrNone))));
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

export async function saveAndStop(server: RunningLocalGameServer, savedWorld: SavedWorld): Promise<boolean> {
    const saving = savedWorld.close(LAST_SAVE_MS), closeFramesSent = new Promise(sent => void setTimeout(sent, CLOSE_FRAMES_SENT_MS));
    server.stop();
    const {failureOrNone, waitingRecords} = await saving;
    await closeFramesSent;
    const isSaved = failureOrNone === undefined && waitingRecords === 0;
    if (isSaved) console.log("The world was saved.");
    else console.error(`THE LAST CHANGES TO THE WORLD WERE NOT SAVED (${waitingRecords} records): ${failureOrNone ?? "there was no time left"}`);
    return isSaved;
}

export function stopAfterSaving(server: RunningLocalGameServer, savedWorld: SavedWorld): void {
    const stop = (): void => {
        for (const signal of STOP_SIGNALS) process.removeListener(signal, stop);
        void saveAndStop(server, savedWorld).then(isSaved => process.exit(isSaved ? SAVED_EXIT_CODE : UNSAVED_EXIT_CODE));
    };
    for (const signal of STOP_SIGNALS) process.prependOnceListener(signal, stop);
}
