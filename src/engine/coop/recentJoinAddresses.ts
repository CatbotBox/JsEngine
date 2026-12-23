import type {World} from "../core/world";
import {SaveData} from "../saveData/saveData";
import type {SaveDocument} from "../saveData/saveDocument";

export interface JoinAddresses {
    readonly last: string;
    readonly recent: readonly string[];
}

const FIRST_VERSION = 1;
const FIRST_INDEX = 0;
const NO_ADDRESSES: JoinAddresses = {last: "", recent: []};

function isText(value: unknown): value is string {
    return typeof value === "string";
}

function joinAddressesOf(data: unknown): JoinAddresses | undefined {
    const {last, recent} = (data ?? {}) as Partial<Record<keyof JoinAddresses, unknown>>;
    return isText(last) && Array.isArray(recent) && recent.every(isText) ? {last, recent} : undefined;
}

export const JOIN_ADDRESSES_DOCUMENT: SaveDocument<JoinAddresses> = {
    key: "joinAddresses",
    version: FIRST_VERSION,
    fallback: () => NO_ADDRESSES,
    read: joinAddressesOf,
};

function saveDataOf(world: World): SaveData {
    return world.resources.getOrCreate(SaveData);
}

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
