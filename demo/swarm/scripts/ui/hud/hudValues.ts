import type {HudValues} from "@jsengine/engine/ui";
import type {Int} from "@jsengine/engine/scene";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {SwarmPhase} from "../../../generated/resources";
import type {SwarmConfig, SwarmRunOptions, SwarmState} from "../../../generated/resources";
import {FIRST_SHIP_MODEL} from "../../player/shipComponents";

const LAST_LIFE = 1;
const SECONDS_DIGITS = 2;
const ZERO_DIGIT = "0";
const NO_MAGAZINE = 0;
const NO_PICKS: readonly Int[] = [];
const UNNAMED = "";
const UNBOUNDED = Number.POSITIVE_INFINITY;

export interface RunNames {
    readonly ship: string;
    readonly difficulty: string;
}

export class HudFrame {
    public state!: SwarmState;
    public swarmConfig!: SwarmConfig;
    public options: SwarmRunOptions | undefined;
    public names: RunNames = {ship: UNNAMED, difficulty: UNNAMED};
    public ownedPicks: readonly Int[] = NO_PICKS;
    public columns = UNBOUNDED;
    public rows = UNBOUNDED;
    public localMagazine = NO_MAGAZINE;
    public localModel = FIRST_SHIP_MODEL;

    public get pilot(): string {
        return this.swarmConfig.pilotName;
    }
}

function runTimeText(runTimeMs: number): string {
    const seconds = Math.floor(runTimeMs / MS_PER_SECOND);
    return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, ZERO_DIGIT)}`;
}

export function stateValues(state: SwarmState, pilot: string, names: RunNames): HudValues {
    return {
        pilot, score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills, bestCombo: state.bestCombo,
        time: runTimeText(state.runTimeMs), rerolls: state.rerolls, ship: names.ship, difficulty: names.difficulty,
    };
}

export function onLastLife(state: SwarmState): boolean {
    return state.lives === LAST_LIFE && (state.phase === SwarmPhase.Playing || state.phase === SwarmPhase.Choosing);
}
