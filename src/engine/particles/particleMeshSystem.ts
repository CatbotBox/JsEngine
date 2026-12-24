import type {System, SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {MeshCrowd} from "../rendering/3d/meshCrowd";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import type {ParticleLayer} from "./particleEffect";
import {isMeshInSpace} from "./particleEffectFields";
import {ParticleMeshes} from "./particleMeshes";
import type {Particles} from "./particles";

export class ParticleMeshSystem extends ParticleCrowdSystem<MeshCrowd> {
    protected override crowdOf(world: World, particles: Particles): MeshCrowd {
        const meshes = new ParticleMeshes(world, particles);
        return Object.assign(new MeshCrowd(), {visit: meshes.visit.bind(meshes)});
    }

    protected override shows(layer: ParticleLayer): boolean {
        return isMeshInSpace(layer);
    }

    override onUpdate(): void {
        this.crowd.version = this.particles.version;
        super.onUpdate();
    }
}

export const PARTICLE_MESH_SYSTEMS: readonly SystemCtor<System>[] = [ParticleMeshSystem];
