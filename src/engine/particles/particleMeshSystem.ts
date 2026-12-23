import type {System, SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {MeshCrowd} from "../rendering/3d/meshCrowd";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import {ParticleMeshes} from "./particleMeshes";
import type {Particles} from "./particles";

export class ParticleMeshSystem extends ParticleCrowdSystem {
    protected override crowdOf(world: World, particles: Particles): MeshCrowd {
        const meshes = new ParticleMeshes(world, particles);
        return Object.assign(new MeshCrowd(), {visit: meshes.visit.bind(meshes)});
    }
}

export const PARTICLE_MESH_SYSTEMS: readonly SystemCtor<System>[] = [ParticleMeshSystem];
