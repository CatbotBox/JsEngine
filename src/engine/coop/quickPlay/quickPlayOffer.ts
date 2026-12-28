import {Resource} from "../../core/resource";
import type {World} from "../../core/world";
import {MatchRefusal} from "./matchProtocol";
import type {MatchAnswer, MatchRequests} from "./matchRequests";

export const QuickPlayState = {
    Unknown: "unknown",
    Absent: "absent",
    Offered: "offered",
} as const;

export type QuickPlayState = typeof QuickPlayState[keyof typeof QuickPlayState];

export class QuickPlayOffer extends Resource {
    private _state: QuickPlayState = QuickPlayState.Unknown;
    private readonly _versionOrNone: Promise<string | undefined>;

    public constructor(private readonly _requests: MatchRequests, private _openedMatchOrNone: string | undefined) {
        super();
        this._versionOrNone = this.askVersion();
    }

    public get state(): QuickPlayState {
        return this._state;
    }

    public find(mode: string, playerNameOrNone?: string): Promise<MatchAnswer> {
        return this.askWithVersion(version => this._requests.find({mode, version, name: playerNameOrNone}));
    }

    public join(code: string, playerNameOrNone?: string): Promise<MatchAnswer> {
        return this.askWithVersion(version => this._requests.join(code, {version, name: playerNameOrNone}));
    }

    public takeOpenedMatch(): string | undefined {
        const opened = this._openedMatchOrNone;
        this._openedMatchOrNone = undefined;
        return opened;
    }

    private async askVersion(): Promise<string | undefined> {
        const version = await this._requests.askVersion();
        this._state = version === undefined ? QuickPlayState.Absent : QuickPlayState.Offered;
        return version;
    }

    private async askWithVersion(ask: (version: string) => Promise<MatchAnswer>): Promise<MatchAnswer> {
        const version = await this._versionOrNone;
        return version === undefined ? MatchRefusal.Failed : ask(version);
    }
}

export function isQuickPlayOffered(world: World): boolean {
    return world.resources.tryGet(QuickPlayOffer)?.state === QuickPlayState.Offered;
}
