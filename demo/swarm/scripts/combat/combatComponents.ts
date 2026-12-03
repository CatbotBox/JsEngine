import {Component} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";

export class Bullet extends Component {
    public static readonly schema = componentSchema(Bullet, "Bullet")
        .integer("remainingDamage")
        .number("xUnitsPerSecond").replicated()
        .number("yUnitsPerSecond").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public remainingDamage: Int = 0;
    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
}

export class Ricochet extends Component {
    public static readonly category = SWARM_CATEGORY;

    public remainingBounces: Int = 0;
}

export class Homing extends Component {
    public static readonly category = SWARM_CATEGORY;

    public turnRadPerSecond = 0;
    public searchRadiusUnits = 0;
}

export class Explosive extends Component {
    public static readonly category = SWARM_CATEGORY;

    public radiusUnits = 0;
    public damage: Int = 0;
}

export class Needle extends Component {
    public static readonly schema = componentSchema(Needle, "Needle")
        .integer("damageLossPerHit")
        .category(SWARM_CATEGORY)
        .build();

    public damageLossPerHit: Int = 0;
    public readonly hitEnemies: Entity[] = [];
}

export class Spark extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class BombShockwave extends Component {
    public static readonly category = SWARM_CATEGORY;
}
