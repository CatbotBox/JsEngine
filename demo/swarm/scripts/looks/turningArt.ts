import {Component} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {SPRITE_ANIMATION_ASSET_TYPE_NAME} from "@jsengine/engine/animation";
import type {SpriteAnimation} from "@jsengine/engine/animation";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import type {Rgb} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";

export const Facing = {
    Travel: "travel",
    Ship: "ship",
    Steered: "steered",
} as const;

export type Facing = typeof Facing[keyof typeof Facing];

export const ANIMATED_POSE = -1;

export class TurningArt extends Component {
    public static readonly schema = componentSchema(TurningArt, "TurningArt")
        .asset("animation", SPRITE_ANIMATION_ASSET_TYPE_NAME)
        .enum("facing", Facing)
        .number("turnRadPerSecond")
        .rgb("debrisTint")
        .category(SWARM_CATEGORY)
        .build();

    public animation: SpriteAnimation | undefined = undefined;
    public facing: Facing = Facing.Travel;
    public turnRadPerSecond = 0;
    public debrisTint: Rgb = WHITE_RGB;
    public placed = false;
    public lastX = 0;
    public lastY = 0;
    public headingRad = 0;
    public targetRad = 0;
    public pose = ANIMATED_POSE;
    public elapsedMs = 0;
}

export function debrisTintOf(world: World, entity: Entity): Rgb {
    return world.entityManager.getComponent<TurningArt>(entity, TurningArt)?.debrisTint ?? WHITE_RGB;
}
