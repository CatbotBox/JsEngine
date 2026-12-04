import type {EditorTickStats} from "../../editorProtocol";
import {GAME_STATS_POLL_INTERVAL_MS, tickRates} from "../../model/gameStats";
import type {TickRates} from "../../model/gameStats";

export type TickStatsRequest = () => Promise<EditorTickStats>;

const NO_ELAPSED_MS = 0;

function ignorePollFailure(): void {
}

export class GameStatsPoll {
    private _previous: EditorTickStats | undefined;
    private _rates: TickRates | undefined;
    private _sincePollMs = GAME_STATS_POLL_INTERVAL_MS;
    private _polling = false;

    public get rates(): TickRates | undefined {
        return this._rates;
    }

    public get latest(): EditorTickStats | undefined {
        return this._previous;
    }

    public advance(elapsedMs: number, request: TickStatsRequest): void {
        this._sincePollMs += elapsedMs;
        if (this._polling || this._sincePollMs < GAME_STATS_POLL_INTERVAL_MS) return;
        this._sincePollMs = NO_ELAPSED_MS;
        this._polling = true;
        request().then(current => {
            if (this._previous !== undefined) this._rates = tickRates(this._previous, current) ?? this._rates;
            this._previous = current;
        }, ignorePollFailure).finally(() => this._polling = false);
    }

    public reset(): void {
        this._previous = undefined;
        this._rates = undefined;
        this._sincePollMs = GAME_STATS_POLL_INTERVAL_MS;
    }
}
