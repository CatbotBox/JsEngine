import type {WorldWorkerPage} from "./worldWorkerPage";

export interface PageHostContext {
    readonly container: HTMLElement;
    readonly page: WorldWorkerPage;
}

export interface PageHostFeature {
    unlock?(): void;
    unlockOnceAllowed?(): void;
    install(context: PageHostContext): () => void;
}
