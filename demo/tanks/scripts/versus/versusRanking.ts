import {formatHudText} from "@jsengine/engine/ui";
import type {FreeForAllHudConfig, TanksConfig} from "../../generated/resources";
import {NO_PLAYER} from "../components";
import {playerTintOf, tankTintOf} from "../look/playerTints";
import {VersusStanding} from "./versusComponents";
import type {Color} from "@jsengine/engine/rendering";
import type {EntityQuery} from "@jsengine/engine/core";

const PERCENT = 100;
const NO_SHOTS = 0;

export interface Participant {
    readonly slot: number;
    readonly bot: boolean;
    readonly botStyle: number;
}

export function copyStanding(to: VersusStanding, from: Readonly<VersusStanding>): void {
    to.slot = from.slot;
    to.ownerId = from.ownerId;
    to.bot = from.bot;
    to.botStyle = from.botStyle;
    to.wins = from.wins;
    to.kills = from.kills;
    to.deaths = from.deaths;
    to.shots = from.shots;
    to.hits = from.hits;
}

const STANDING_ROWS = {read: {standing: VersusStanding}};

export class StandingRecords {
    private readonly _records: VersusStanding[] = [];
    private _count = 0;

    public get count(): number {
        return this._count;
    }

    public at(index: number): VersusStanding {
        return this._records[index];
    }

    public gather(query: EntityQuery<(typeof VersusStanding)[]>): void {
        const records = this._records;
        this._count = 0;
        query.stream(STANDING_ROWS).consume(({standing}) => {
            if (records.length <= this._count) records.push(new VersusStanding());
            copyStanding(records[this._count++], standing);
        });
    }

    public ofSlot(slot: number): VersusStanding | undefined {
        for (let i = 0; i < this._count; i++) {
            if (this._records[i].slot === slot) return this._records[i];
        }
        return undefined;
    }

    public ranked(): VersusStanding[] {
        return this._records.slice(0, this._count).sort(byStanding);
    }
}

export function byStanding(a: Readonly<VersusStanding>, b: Readonly<VersusStanding>): number {
    return b.wins - a.wins || b.kills - a.kills || a.deaths - b.deaths || a.slot - b.slot;
}

export function shortNameOf(hud: FreeForAllHudConfig, participant: Participant): string {
    return formatHudText(participant.bot ? hud.botName : hud.playerName, {slot: participant.slot});
}

export function longNameOf(hud: FreeForAllHudConfig, participant: Participant): string {
    return formatHudText(participant.bot ? hud.botLongName : hud.playerLongName, {slot: participant.slot});
}

export function participantTintOf(config: TanksConfig, participant: Participant): Color {
    return participant.bot ? tankTintOf(config, NO_PLAYER, participant.botStyle) : playerTintOf(config, participant.slot);
}

export function accuracyTextOf(hud: Pick<FreeForAllHudConfig, "accuracyFormat" | "noShotsText">, shots: number, hits: number): string {
    if (shots === NO_SHOTS) return hud.noShotsText;
    return formatHudText(hud.accuracyFormat, {percent: Math.round(Math.min(hits, shots) * PERCENT / shots)});
}
