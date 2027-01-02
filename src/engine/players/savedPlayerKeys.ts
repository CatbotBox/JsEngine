import type {World} from "../core/world";
import {SAVED_FLAG, SAVED_TEXT, savedRecord} from "../saveData/savedShapes";
import {savedCollection} from "../savedWorlds/savedCollection";
import type {SavedWorld} from "../savedWorlds/savedWorld";
import type {PlayerKeyRecord, PlayerKeyStore} from "./playerKeyStore";
import {PlayerKeyPlace} from "./serverPlayers";

export const PLAYER_KEYS = savedCollection<PlayerKeyRecord>("playerKeys", savedRecord({verifier: SAVED_TEXT, playerId: SAVED_TEXT, hasMoved: SAVED_FLAG}));

class SavedPlayerKeys implements PlayerKeyStore {
    public constructor(public readonly saved: SavedWorld) {
    }

    public get(tag: string): PlayerKeyRecord | undefined {
        return this.saved.get(PLAYER_KEYS, tag);
    }

    public set(tag: string, record: PlayerKeyRecord): void {
        this.saved.set(PLAYER_KEYS, tag, record);
    }
}

export function keepPlayerKeys(world: World, saved: SavedWorld): void {
    const store = world.resources.tryGet(PlayerKeyPlace)?.store;
    if (store instanceof SavedPlayerKeys && store.saved === saved) return;
    world.resources.insert(new PlayerKeyPlace(new SavedPlayerKeys(saved)));
}
