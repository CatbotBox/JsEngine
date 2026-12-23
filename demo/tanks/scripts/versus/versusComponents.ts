import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {EXPIRED, FIRST_BOT_STYLE, NO_PLAYER, TANKS_CATEGORY} from "../components";

export const VersusPhase = {
    Waiting: 0,
    Countdown: 1,
    Round: 2,
    Results: 3,
    MatchOver: 4,
} as const;

export type VersusPhase = typeof VersusPhase[keyof typeof VersusPhase];

export const NO_SLOT = NO_PLAYER;
export const NO_PHASE_END = 0;

const FIRST_ROUND = 0;

export class VersusMatch extends Component {
    public static readonly schema = componentSchema(VersusMatch, "VersusMatch")
        .integer("phase").replicated()
        .integer("round").replicated()
        .integer("phaseEndTick").replicated()
        .integer("roundWinner").replicated()
        .integer("matchWinner").replicated()
        .integer("rematchReady").replicated()
        .integer("rematchVoters").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public phase: Int = VersusPhase.Waiting;
    public round: Int = FIRST_ROUND;
    public phaseEndTick: Int = NO_PHASE_END;
    public roundWinner: Int = NO_SLOT;
    public matchWinner: Int = NO_SLOT;
    public rematchReady: Int = 0;
    public rematchVoters: Int = 0;
}

export class VersusStanding extends Component {
    public static readonly schema = componentSchema(VersusStanding, "VersusStanding")
        .integer("slot").replicated()
        .integer("ownerId").replicated()
        .boolean("bot").replicated()
        .integer("botStyle").replicated()
        .integer("wins").replicated()
        .integer("kills").replicated()
        .integer("deaths").replicated()
        .integer("shots").replicated()
        .integer("hits").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public slot: Int = NO_SLOT;
    public ownerId: Int = 0;
    public bot = false;
    public botStyle: Int = FIRST_BOT_STYLE;
    public wins: Int = 0;
    public kills: Int = 0;
    public deaths: Int = 0;
    public shots: Int = 0;
    public hits: Int = 0;
}

export class VersusKill extends Component {
    public static readonly schema = componentSchema(VersusKill, "VersusKill")
        .integer("serial").replicated()
        .integer("killer").replicated()
        .boolean("killerBot").replicated()
        .integer("victim").replicated()
        .boolean("victimBot").replicated()
        .integer("expiryTick")
        .category(TANKS_CATEGORY)
        .build();

    public serial: Int = 0;
    public killer: Int = NO_SLOT;
    public killerBot = false;
    public victim: Int = NO_SLOT;
    public victimBot = false;
    public expiryTick: Int = EXPIRED;
}

export class VersusRankCell extends Component {
    public static readonly category = TANKS_CATEGORY;

    public rank: Int = 0;
    public firstColumn: Int = 0;
    public columns: Int = 0;
}

export class VersusFeedLine extends Component {
    public static readonly category = TANKS_CATEGORY;

    public line: Int = 0;
}
