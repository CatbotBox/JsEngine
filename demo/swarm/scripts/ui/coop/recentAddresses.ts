import type {World} from "@jsengine/engine/core";
import {saveDataOf} from "../../progress/progress";
import {JOIN_ADDRESSES_DOCUMENT} from "../../progress/saveDocuments";
import type {SavedJoinAddresses} from "../../progress/saveDocuments";

export function savedJoinAddresses(world: World): SavedJoinAddresses {
    return saveDataOf(world).load(JOIN_ADDRESSES_DOCUMENT);
}

export function rememberJoinAttempt(world: World, address: string): void {
    const saved = savedJoinAddresses(world);
    if (saved.last !== address) saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: address, recent: saved.recent});
}

export function rememberJoinedAddress(world: World, address: string, keptCount: number): void {
    const saved = savedJoinAddresses(world);
    const recent = [address, ...saved.recent.filter(each => each !== address)].slice(0, keptCount);
    saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: address, recent});
}
