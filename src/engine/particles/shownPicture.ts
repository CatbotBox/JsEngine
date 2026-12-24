import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {DrawnParticle} from "./particleCrowd";
import type {ParticleLayer} from "./particleEffect";

export function shownPicture({image, frames}: ParticleLayer, {clip, life}: DrawnParticle): SpriteImage | undefined {
    const clips = frames?.clips, pictures = clips?.[clip % clips.length].frames;
    return pictures === undefined ? image : pictures[Math.floor(life * pictures.length)];
}
