import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {RenderBackendKind} from "../rendering/renderBackend";
import type {RenderPassCtor} from "../rendering/renderPasses";
import type {HostedWorldFrames} from "./hostedWorldFrames";

export interface HostedWorldBackend {
    readonly passes: readonly RenderPassCtor[];

    start?(child: World): unknown;
}

export type HostedWorldBackendLoader = () => HostedWorldBackend | Promise<HostedWorldBackend>;

export type HostedWorldBackends = Readonly<Partial<Record<RenderBackendKind, HostedWorldBackendLoader>>>;

export type HostedWorldBackendInstaller = (child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[]) => void;

export class HostedWorldRendering extends Resource {
    public constructor(public readonly kind: RenderBackendKind, public readonly install: HostedWorldBackendInstaller) {
        super();
    }
}
