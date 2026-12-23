import {NetworkRoles} from "../core/networkRoles";
import type {Resource, ResourceCtor} from "../core/resource";
import {System} from "../core/system";
import type {World} from "../core/world";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {particlesOf} from "./particles";
import type {Particles} from "./particles";

export abstract class ParticleCrowdSystem extends System {
    private _particles!: Particles;
    private _crowd!: Resource;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    protected abstract crowdOf(world: World, particles: Particles): Resource;

    protected override onCreate(): void {
        this._particles = particlesOf(this.world);
        this._crowd = this.crowdOf(this.world, this._particles);
    }

    protected override onDestroy(): void {
        this.world.resources.remove(this._crowd.constructor as ResourceCtor<Resource>);
    }

    onUpdate(): void {
        if (this._particles.aliveCount() > 0) this.world.resources.insert(this._crowd);
        else this.world.resources.remove(this._crowd.constructor as ResourceCtor<Resource>);
    }
}
