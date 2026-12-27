import type {World} from "../core/world";
import {leaderboardsOf} from "./leaderboards";
import type {LeaderboardKey} from "./leaderboardSettings";

export const REFRESH_REST_MS = 200;

const NO_REST_MS = 0;

export class RestedRefresh {
    private _keyOrNone: LeaderboardKey | undefined;
    private _restMs = NO_REST_MS;

    public now(world: World, key: LeaderboardKey): void {
        this.cancel();
        leaderboardsOf(world).refresh(key);
    }

    public afterRest(key: LeaderboardKey): void {
        this._keyOrNone = key;
        this._restMs = REFRESH_REST_MS;
    }

    public cancel(): void {
        this._keyOrNone = undefined;
    }

    public update(world: World): void {
        if (this._keyOrNone === undefined) return;
        this._restMs -= world.time.deltaTimeMs;
        if (this._restMs <= NO_REST_MS) this.now(world, this._keyOrNone);
    }
}
