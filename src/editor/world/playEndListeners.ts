import {Resource} from "../../engine/core";

export class PlayEndListeners extends Resource {
    private readonly listeners: (() => void)[] = [];

    public add(listener: () => void): void {
        this.listeners.push(listener);
    }

    public notify(): void {
        for (const listener of this.listeners) listener();
    }
}
