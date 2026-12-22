import {Component} from "../core/component";

export type WorldPlacement = "ownWorker";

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

export type HostedChild = OwnWorkerChild;

export class HostedWorld extends Component {
    public constructor(public readonly child: HostedChild) {
        super();
    }

    public get placement(): WorldPlacement {
        return this.child.placement;
    }
}
