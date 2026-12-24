import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {WorldSpaceRenderBoundsComputeSystem} from "../rendering/worldSpaceRenderBoundsComputeSystem";
import {particlesOf} from "./particles";
import type {Particles} from "./particles";
import type {ParticleLayer} from "./particleEffect";

export abstract class ParticleCrowdSystem extends System {
    protected particles!: Particles;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    protected abstract shows(layer: ParticleLayer): boolean;

    protected abstract show(): void;

    protected abstract hide(): void;

    protected override onCreate(): void {
        this.particles = particlesOf(this.world);
    }

    protected override onDestroy(): void {
        this.hide();
    }

    onUpdate(): void {
        let isShown = false;
        this.particles.visitCrowds(({count}, layer) => isShown ||= count > 0 && this.shows(layer));
        if (isShown) this.show();
        else this.hide();
    }
}
