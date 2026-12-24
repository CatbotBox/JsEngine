import type {Entity, World} from "../core";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {ParticleEffect, ParticleLayer, particlesOf} from "../particles";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {FieldOfView} from "../rendering/3d/fieldOfView";
import {LocalRotation} from "../translation";

const QUARTER_TURN_RAD = Math.PI / 2;
const AHEAD_UNITS = 4;

export const UPPER_LEFT_RGB = 0xFF0000;
export const UPPER_RIGHT_RGB = 0x00FF00;
export const LOWER_LEFT_RGB = 0x0000FF;

export function showFacingPicture(world: World, camera: Entity): void {
    const [x, y, z, w] = Array.from(Quaternions.eulerToQuat(Vec.alloc3(0, QUARTER_TURN_RAD)) as unknown as Float32Array);
    world.entityManager.addComponent(camera, new FieldOfView());
    world.entityManager.addComponent(camera, new LocalRotation(x, y, z, w));
    const image = SpriteImage.fromPattern(["rg", "b."], {r: UPPER_LEFT_RGB, g: UPPER_RIGHT_RGB, b: LOWER_LEFT_RGB});
    const layers = [Object.assign(new ParticleLayer(), {image, facesCamera: true})];
    particlesOf(world).burst(Object.assign(new ParticleEffect(), {layers}), AHEAD_UNITS, 0);
}
