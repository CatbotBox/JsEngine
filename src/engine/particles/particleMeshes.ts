import type {World} from "../core/world";
import {MAT4_ELEMENT, MAT4_FLOATS} from "../math/mat4Layout";
import {asFloat32Array} from "../math/types/vec";
import type {ReadonlyVec16} from "../math/types/vec";
import type {Color} from "../rendering/color";
import type {Mesh} from "../rendering/3d/mesh";
import type {CrowdMeshVisitor} from "../rendering/3d/meshCrowd";
import {facingPicture} from "./facingPicture";
import {DrawnParticle} from "./particleCrowd";
import type {ParticleSpot} from "./particleCrowd";
import type {ParticleLayer} from "./particleEffect";
import {isMeshInSpace} from "./particleEffectFields";
import type {Particles} from "./particles";
import {shownPicture} from "./shownPicture";

const INITIAL_ROWS = 32;
const GROWTH_FACTOR = 2;
const NO_FRAME = -1;
const WHOLE = 1;
const AXES = [0, 1, 2];

export class ParticleMeshes {
    private readonly _drawn = new DrawnParticle();
    private readonly _meshes: Mesh[] = [];
    private readonly _colors: Color[] = [];
    private _matrices = new Float32Array(INITIAL_ROWS * MAT4_FLOATS);
    private _placedFrame = NO_FRAME;
    private _placedFor: ReadonlyVec16 | undefined;

    public constructor(private readonly world: World, private readonly particles: Particles) {
    }

    public visit(cameraMatrix: ReadonlyVec16, visitor: CrowdMeshVisitor): void {
        const frame = this.world.time.frameCount;
        if (frame !== this._placedFrame || cameraMatrix !== this._placedFor) this.placeAll(asFloat32Array(cameraMatrix));
        this._placedFrame = frame;
        this._placedFor = cameraMatrix;
        for (let row = 0; row < this._meshes.length; row++) visitor(this._meshes[row], this._colors[row], this._matrices, row);
    }

    private placeAll(camera: Float32Array): void {
        this._meshes.length = this._colors.length = 0;
        this.particles.visitCrowds((crowd, layer, origin, stepsBack, stepSeconds) => {
            if (!isMeshInSpace(layer)) return;
            for (let index = 0; index < crowd.count; index++) if (crowd.drawnInto(this._drawn, layer, index, stepsBack, stepSeconds)) this.place(layer, origin, camera);
        });
    }

    private place(layer: ParticleLayer, origin: ParticleSpot, camera: Float32Array): void {
        const {x, y, z, scale, angle, color} = this._drawn, at = this._meshes.length * MAT4_FLOATS, picture = layer.mesh === undefined ? shownPicture(layer, this._drawn) : undefined;
        const mesh = layer.mesh ?? (picture === undefined ? undefined : facingPicture(picture));
        if (mesh === undefined) return;
        if (at === this._matrices.length) this.grow();
        const matrices = this._matrices, along = Math.cos(angle) * scale, across = Math.sin(angle) * scale;
        this._meshes.push(mesh);
        this._colors.push(color);
        matrices.fill(0, at, at + MAT4_FLOATS);
        if (layer.mesh === undefined) {
            for (const axis of AXES) {
                matrices[at + MAT4_ELEMENT.m00 + axis] = camera[MAT4_ELEMENT.m00 + axis] * along + camera[MAT4_ELEMENT.m01 + axis] * across;
                matrices[at + MAT4_ELEMENT.m01 + axis] = camera[MAT4_ELEMENT.m01 + axis] * along - camera[MAT4_ELEMENT.m00 + axis] * across;
                matrices[at + MAT4_ELEMENT.m02 + axis] = camera[MAT4_ELEMENT.m02 + axis] * scale;
            }
        } else {
            matrices[at + MAT4_ELEMENT.m00] = matrices[at + MAT4_ELEMENT.m22] = along;
            matrices[at + MAT4_ELEMENT.m02] = across;
            matrices[at + MAT4_ELEMENT.m20] = -across;
            matrices[at + MAT4_ELEMENT.m11] = scale;
        }
        matrices[at + MAT4_ELEMENT.m03] = origin.x + x;
        matrices[at + MAT4_ELEMENT.m13] = origin.y + y;
        matrices[at + MAT4_ELEMENT.m23] = origin.z + z;
        matrices[at + MAT4_ELEMENT.m33] = WHOLE;
    }

    private grow(): void {
        const matrices = new Float32Array(this._matrices.length * GROWTH_FACTOR);
        matrices.set(this._matrices);
        this._matrices = matrices;
    }
}
