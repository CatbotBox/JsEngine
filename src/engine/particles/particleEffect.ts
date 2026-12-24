import type {EaseCurve} from "../animation/easeCurve";
import type {SpriteAnimation} from "../animation/spriteAnimation";
import {Resource} from "../core/resource";
import {Vec3} from "../math/types/vec";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {Mesh} from "../rendering/3d/mesh";
import {WHITE_RGB} from "../rendering/packedRgb";
import {ParticleAim} from "./particleAim";

const ONE_PARTICLE = 1;
const NO_RATE = 0;
const FORWARD = 1;
const DEFAULT_LIFETIME_MS = 500;
const UNSCALED = 1;
const OPAQUE = 1;
const WHOLE = 1;
const DEFAULT_SEED = 1;
const DEFAULT_MAX_PER_LAYER = 1000;

export class ParticleRange {
    public constructor(public min = 0, public max = min) {
    }
}

export class ParticleStart {
    public boxUnits = Vec3.alloc();
    public aim = ParticleAim.Fan;
    public direction = Vec3.alloc(FORWARD);
    public spreadRad = Math.PI;
    public evenly = false;
    public radiusUnits = new ParticleRange();
    public speedUnitsPerSecond = new ParticleRange();
    public minDriftUnitsPerSecond = Vec3.alloc();
    public maxDriftUnitsPerSecond = Vec3.alloc();
}

export class ParticleForces {
    public gravityUnitsPerSecondSquared = Vec3.alloc();
    public dragPerSecond = NO_RATE;
    public landsBelowUnits: number | undefined;
}

export class ParticleTurn {
    public angleRad = new ParticleRange();
    public spinRadiansPerSecond = new ParticleRange();
    public alongFlight = false;
}

export class ParticleEndColor {
    public color = WHITE_RGB;
    public fraction = WHOLE;
}

export class ParticleLayer {
    public image: SpriteImage | undefined;
    public frames: SpriteAnimation | undefined;
    public facesCamera = false;
    public mesh: Mesh | undefined;
    public burst = ONE_PARTICLE;
    public perSecond = NO_RATE;
    public lifetimeMs = new ParticleRange(DEFAULT_LIFETIME_MS);
    public offsetUnits = Vec3.alloc();
    public start: ParticleStart | undefined;
    public forces: ParticleForces | undefined;
    public turn: ParticleTurn | undefined;
    public scale = new ParticleRange(UNSCALED);
    public scaleOverLife: EaseCurve | undefined;
    public opacity = OPAQUE;
    public opacityOverLife: EaseCurve | undefined;
    public colors: number[] = [];
    public endColor: ParticleEndColor | undefined;
    public reports = false;
}

export class ParticleEffect extends Resource {
    public seed = DEFAULT_SEED;
    public maxPerLayer = DEFAULT_MAX_PER_LAYER;
    public layers: ParticleLayer[] = [];
}
