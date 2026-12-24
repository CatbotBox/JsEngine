import {NetworkRoles} from "../core/networkRoles";
import type {Resource, ResourceCtor} from "../core/resource";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {WorldSpaceRenderBoundsComputeSystem} from "../rendering/worldSpaceRenderBoundsComputeSystem";
import {particlesOf} from "./particles";
import type {Particles} from "./particles";
import type {ParticleLayer} from "./particleEffect";

export abstract class ParticleCrowdSystem<Crowd extends Resource> extends System {
    protected particles!: Particles;
    protected crowd!: Crowd;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    protected abstract crowdOf(world: World, particles: Particles): Crowd;

    protected abstract shows(layer: ParticleLayer): boolean;

    protected override onCreate(): void {
        this.particles = particlesOf(this.world);
        this.crowd = this.crowdOf(this.world, this.particles);
    }

    protected override onDestroy(): void {
        this.world.resources.remove(this.crowd.constructor as ResourceCtor<Resource>);
    }

    onUpdate(): void {
        let isShown = false;
        this.particles.visitCrowds(({count}, layer) => isShown ||= count > 0 && this.shows(layer));
        if (isShown) this.world.resources.insert(this.crowd);
        else this.world.resources.remove(this.crowd.constructor as ResourceCtor<Resource>);
    }
}
