import type {World} from "../core/world";
import {saveDataOf} from "../saveData/saveData";
import {savedDocument} from "../saveData/saveDocument";
import {SAVED_TEXT, savedList, savedRecord} from "../saveData/savedShapes";

export interface JoinAddresses {
    readonly last: string;
    readonly recent: readonly string[];
}

const FIRST_INDEX = 0;

export const JOIN_ADDRESSES_DOCUMENT = savedDocument<JoinAddresses>("joinAddresses", savedRecord({last: SAVED_TEXT, recent: savedList(SAVED_TEXT)}), () => ({last: "", recent: []}));

export function savedJoinAddresses(world: World): JoinAddresses {
    return saveDataOf(world).load(JOIN_ADDRESSES_DOCUMENT);
}

export function rememberJoinAttempt(world: World, address: string): void {
    const saved = savedJoinAddresses(world);
    if (saved.last !== address) saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: address, recent: saved.recent});
}

export function rememberJoinedAddress(world: World, address: string, keptCount: number): void {
    const others = savedJoinAddresses(world).recent.filter(each => each !== address);
    saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: address, recent: [address, ...others].slice(FIRST_INDEX, keptCount)});
}
