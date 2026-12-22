import type {World} from "../../../src/engine/core";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDocument} from "../../../src/engine/saveData";
import {RUN_OPTIONS_DOCUMENT, TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";

export type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

export const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];
export const NORMAL_CHOSEN: SavedDocument = [RUN_OPTIONS_DOCUMENT, {difficulty: "NORMAL"}];

export function storeOf(...documents: readonly SavedDocument[]): MemorySaveDataStore {
    return new MemorySaveDataStore(documents.map(([document, data]) => [document.key, saveDocumentText(document.version, data)]));
}

export function storeOnNormalWith(...documents: readonly SavedDocument[]): MemorySaveDataStore {
    return storeOf(NORMAL_CHOSEN, ...documents);
}

export function tipsSeenStore(): MemorySaveDataStore {
    return storeOnNormalWith(TIPS_SEEN);
}

export async function insertSaveData(world: World, store: MemorySaveDataStore = tipsSeenStore()): Promise<SaveData> {
    return world.resources.insert(await SaveData.open(store));
}
