import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {BossKind} from "../../generated/resources";
import {SWARM_CATEGORY, UNSEEN_COUNT} from "../componentConventions";

export const BossPhase = {
    First: "first",
    Second: "second",
} as const;

export type BossPhase = typeof BossPhase[keyof typeof BossPhase];

export class Boss extends Component {
    public static readonly schema = componentSchema(Boss, "Boss")
        .enum("kind", BossKind).replicated()
        .integer("maxHitPoints").replicated()
        .enum("phase", BossPhase).replicated()
        .boolean("enraged").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public kind: BossKind = BossKind.HiveQueen;
    public maxHitPoints: Int = 0;
    public phase: BossPhase = BossPhase.First;
    public enraged = false;
    public shownHitPoints = UNSEEN_COUNT;
    public flashElapsedMs = 0;
}

export class HiveQueen extends Component {
    public static readonly category = SWARM_CATEGORY;

    public broodCooldownMs = 0;
    public ringCooldownMs = 0;
    public turnRad = 0;
}

export const JuggernautAction = {
    Advancing: "advancing",
    Telegraphing: "telegraphing",
    Charging: "charging",
    Recovering: "recovering",
} as const;

export type JuggernautAction = typeof JuggernautAction[keyof typeof JuggernautAction];

export class Juggernaut extends Component {
    public static readonly schema = componentSchema(Juggernaut, "Juggernaut")
        .enum("action", JuggernautAction).replicated()
        .number("actionRemainingMs")
        .number("chargeX")
        .number("chargeY")
        .category(SWARM_CATEGORY)
        .build();

    public action: JuggernautAction = JuggernautAction.Advancing;
    public actionRemainingMs = 0;
    public chargeX = 0;
    public chargeY = 0;
}

export class TwinLancer extends Component {
    public static readonly category = SWARM_CATEGORY;

    public orbitOffsetRad = 0;
    public orbitRad = 0;
    public volleyCooldownMs = 0;
}

export class ExplosionChain extends Component {
    public static readonly category = SWARM_CATEGORY;

    public xUnits = 0;
    public yUnits = 0;
    public radiusUnits = 0;
    public fired: Int = 0;
    public remaining: Int = 0;
    public intervalMs = 0;
    public cooldownMs = 0;
}
