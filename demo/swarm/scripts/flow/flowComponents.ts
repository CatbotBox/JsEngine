import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {SwarmPhase} from "../../generated/resources";
import type {SwarmState} from "../../generated/resources";
import {SWARM_CATEGORY} from "../componentConventions";

export class SwarmScoreboard extends Component {
    public static readonly schema = componentSchema(SwarmScoreboard, "SwarmScoreboard")
        .enum("phase", SwarmPhase).replicated()
        .integer("score").replicated()
        .integer("kills").replicated()
        .integer("wave").replicated()
        .integer("startWave").replicated()
        .boolean("customRun").replicated()
        .integer("lives").replicated()
        .integer("bombs").replicated()
        .number("intermissionRemainingMs").replicated()
        .boolean("lastClearEarnedBomb").replicated()
        .integer("combo").replicated()
        .integer("bestCombo").replicated()
        .number("runTimeMs").replicated()
        .integer("rerolls").replicated()
        .integer("difficulty").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public phase: SwarmPhase = SwarmPhase.Title;
    public score: Int = 0;
    public kills: Int = 0;
    public wave: Int = 0;
    public startWave: Int = 0;
    public customRun = false;
    public lives: Int = 0;
    public bombs: Int = 0;
    public intermissionRemainingMs = 0;
    public lastClearEarnedBomb = false;
    public combo: Int = 0;
    public bestCombo: Int = 0;
    public runTimeMs = 0;
    public rerolls: Int = 0;
    public difficulty: Int = 0;
}

export const SCOREBOARD_FIELDS = [
    "phase", "score", "kills", "wave", "startWave", "customRun", "lives", "bombs", "intermissionRemainingMs", "lastClearEarnedBomb", "combo", "bestCombo", "rerolls", "difficulty",
] as const satisfies readonly (keyof SwarmScoreboard & keyof SwarmState)[];
