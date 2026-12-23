import type {World} from "../core/world";
import {HALF} from "../math/units";
import {Sprite} from "../rendering/2d/sprite";
import type {CrowdPainter, CrowdSprite} from "../rendering/2d/spriteCrowd";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import {CellsRenderBackend} from "../rendering/renderBackend";
import type {WorldViewRect} from "../rendering/screenUnits";
import {DrawnParticle} from "./particleCrowd";
import type {ParticleCrowd, ParticleSpot} from "./particleCrowd";
import type {ParticleLayer} from "./particleEffect";
import type {Particles} from "./particles";
import {turnedPicture} from "./turnedPicture";

const UNSCALED = 1;
const SMALLEST_SCALE_ON_CELLS = 0.5;

class ParticleSprite extends Sprite implements CrowdSprite {
    public scale = UNSCALED;
}

export class ParticleSprites {
    private readonly _sprites: ParticleSprite[] = [];
    private readonly _drawn = new DrawnParticle();
    private _used = 0;
    private _onCells = false;

    public constructor(private readonly world: World, private readonly particles: Particles) {
    }

    public paintInto(painter: CrowdPainter, view: WorldViewRect): void {
        this._onCells = this.world.resources.tryGet(CellsRenderBackend) !== undefined;
        this._used = 0;
        for (const shown of this.particles.shown) {
            const layers = shown.effect.layers, count = Math.min(shown.crowds.length, layers.length), origin = shown.originIn(this.world);
            for (let index = 0; index < count; index++) this.paintCrowd(shown.crowds[index], layers[index], origin, view, painter);
        }
    }

    private paintCrowd(crowd: ParticleCrowd, layer: ParticleLayer, origin: ParticleSpot, view: WorldViewRect, painter: CrowdPainter): void {
        const drawn = this._drawn, frames = layer.frames?.clips[0].frames, stepsBack = this.particles.stepsBack, stepSeconds = this.particles.stepSeconds;
        for (let index = 0; index < crowd.count; index++) {
            if (!crowd.drawnInto(drawn, layer, index, stepsBack, stepSeconds)) continue;
            const image = frames === undefined ? layer.image : frames[Math.floor(drawn.life * frames.length)];
            if (image === undefined) return;
            this.paintOne(turnedPicture(image, drawn.angle), origin, view, painter);
        }
    }

    private paintOne(image: SpriteImage, origin: ParticleSpot, view: WorldViewRect, painter: CrowdPainter): void {
        const drawn = this._drawn, scale = this._onCells && drawn.scale >= SMALLEST_SCALE_ON_CELLS ? UNSCALED : drawn.scale;
        const width = image.widthUnits * scale, height = image.heightUnits * scale;
        const x = origin.x + drawn.x - width * HALF - view.xMin, y = origin.y + drawn.y - height * HALF - view.yMin;
        if (x + width < 0 || y + height < 0 || x > view.widthUnits || y > view.heightUnits || (this._onCells && scale < SMALLEST_SCALE_ON_CELLS)) return;
        const sprite = this._sprites[this._used] ??= new ParticleSprite();
        this._used++;
        sprite.image = image;
        sprite.tint = drawn.color;
        sprite.opacity = drawn.opacity;
        sprite.scale = scale;
        painter.drawObject(sprite, x, y, origin.z + drawn.z);
    }
}
