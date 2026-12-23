import type {PresentationBacklog} from "../platform/platform";

export class ScriptedBacklog implements PresentationBacklog {
    private readonly listeners = new Set<() => void>();

    public constructor(public isBacklogged: boolean = false) {
    }

    public get listenerCount(): number {
        return this.listeners.size;
    }

    public backlogged(): boolean {
        return this.isBacklogged;
    }

    public onPresented(listener: () => void): () => void {
        const entry = (): void => listener();
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    public present(): void {
        for (const listener of [...this.listeners]) listener();
    }
}
