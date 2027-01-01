import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {ease, Ease, lerpPackedRgb} from "@jsengine/engine/animation";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalScale} from "@jsengine/engine/translation";
import {fullEffectsShown} from "../effectsLevel";
import {Ripple} from "./lookComponents";
import type {Point} from "./partAssembler";
import {PieceLookSystem} from "./pieceLookSystem";
import {floorColorOf, richLooksShown, spawnVisual} from "./visuals";
import {MarbleConfig} from "../../generated/resources";
import type {PieceLooks, RippleLook} from "../../generated/resources";

const EXPIRED_MS = 0;
const WHOLE = 1;
const FLAT = 1;
const RIPPLE_ROWS = {write: {ripple: Ripple, scale: LocalScale, mesh: RenderMesh}};
const WITH_ENTITIES = {includeEntity: true} as const;

function stagesOf({meshes}: PieceLooks) {
    return [meshes.ripple1, meshes.ripple2, meshes.ripple3, meshes.ripple4];
}

export function spawnRipple(world: World, look: RippleLook, at: Point): void {
    if (!richLooksShown(world) || !fullEffectsShown(world)) return;
    const [mesh] = stagesOf(world.resources.get(MarbleConfig).pieceLooks), {fromUnits, color} = look;
    spawnVisual(world, "ripple", {mesh, at, scale: [fromUnits, FLAT, fromUnits], color, part: new Ripple(look.lifetimeMs, fromUnits, look.toUnits, color, floorColorOf(world))});
}

export class RippleSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([Ripple, LocalScale, RenderMesh]);

    protected animate(): void {
        this.parts.stream(RIPPLE_ROWS, WITH_ENTITIES).consume(this.spread);
    }

    private readonly spread = ({entity, ripple, scale, mesh}: {entity: Entity; ripple: Ripple; scale: LocalScale; mesh: RenderMesh}): void => {
        ripple.remainingMs -= this.deltaMs;
        if (ripple.remainingMs <= EXPIRED_MS) {
            commandBufferOf(this.world).destroyEntity(entity);
            return;
        }
        const age = WHOLE - ripple.remainingMs / ripple.lifetimeMs, stages = stagesOf(this.looks);
        scale.x = scale.z = ripple.fromUnits + (ripple.toUnits - ripple.fromUnits) * ease(Ease.QuadOut, age);
        mesh.mesh = stages[Math.floor(age * stages.length)];
        mesh.color = lerpPackedRgb(ripple.color, ripple.fadeColor, age * age);
    };
}
