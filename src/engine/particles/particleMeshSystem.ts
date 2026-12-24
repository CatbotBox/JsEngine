import type {System, SystemCtor} from "../core/system";
import {MeshCrowd} from "../rendering/3d/meshCrowd";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import type {ParticleLayer} from "./particleEffect";
import {isMeshInSpace} from "./particleEffectFields";
import {ParticleMeshes} from "./particleMeshes";

export class ParticleMeshSystem extends ParticleCrowdSystem {
    private readonly _crowd = new MeshCrowd();

    protected override onCreate(): void {
        super.onCreate();
        const meshes = new ParticleMeshes(this.world, this.particles);
        this._crowd.visit = meshes.visit.bind(meshes);
    }

    protected override shows(layer: ParticleLayer): boolean {
        return isMeshInSpace(layer);
    }

    protected override show(): void {
        this._crowd.version = this.particles.version;
        this.world.resources.insert(this._crowd);
    }

    protected override hide(): void {
        this.world.resources.remove(MeshCrowd);
    }
}

export const PARTICLE_MESH_SYSTEMS: readonly SystemCtor<System>[] = [ParticleMeshSystem];
