import {Component} from "../core/component";
import type {World} from "../core/world";

export type WorldPlacement = "ownWorker" | "sameWorker";

export type HostedWorkerFailureListener = (error: unknown) => void;

export interface HostedWorker {
    onFrame(listener: () => void): () => void;

    onFailed(listener: HostedWorkerFailureListener): () => void;

    trigger(): void;

    stop(): void;
}

export interface OwnWorkerChild {
    readonly placement: "ownWorker";
    readonly worker: HostedWorker;
}

export interface SameWorkerChild {
    readonly placement: "sameWorker";
    readonly world: World;
}

export type HostedChild = OwnWorkerChild | SameWorkerChild;

export class HostedWorld extends Component {
    public constructor(public readonly child: HostedChild) {
        super();
    }

    public get placement(): WorldPlacement {
        return this.child.placement;
    }
}
