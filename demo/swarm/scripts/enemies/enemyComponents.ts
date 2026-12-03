import {Component} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, Rgb} from "@jsengine/engine/scene";
import {SWARM_CATEGORY, UNSEEN_COUNT} from "../componentConventions";

export const NORMAL_DAMAGE_TAKEN = 1;
const NO_STEER_COS = 1;
const NO_STEER_SIN = 0;

export class Enemy extends Component {
    public static readonly schema = componentSchema(Enemy, "Enemy")
        .integer("hitPoints").replicated()
        .number("speedUnitsPerSecond")
        .integer("points")
        .integer("armour")
        .rgb("woundedTint")
        .number("steerCos")
        .number("steerSin")
        .category(SWARM_CATEGORY)
        .build();

    public hitPoints: Int = 0;
    public speedUnitsPerSecond = 0;
    public points: Int = 0;
    public armour: Int = 0;
    public woundedTint: Rgb = WHITE_RGB;
    public steerCos = NO_STEER_COS;
    public steerSin = NO_STEER_SIN;
    public shownHitPoints = UNSEEN_COUNT;
    public damageTakenMultiplier: Int = NORMAL_DAMAGE_TAKEN;
}

export class SteersItself extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class Scatter extends Component {
    public static readonly category = SWARM_CATEGORY;

    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
    public remainingMs = 0;
}

export class EnemyShot extends Component {
    public static readonly schema = componentSchema(EnemyShot, "EnemyShot")
        .boolean("spent")
        .category(SWARM_CATEGORY)
        .build();

    public spent = false;
    public heard = false;
}
