import {Resource} from "../../core";
import type {Entity} from "../../core";

export class UiPointerDowns extends Resource {
    private readonly _origins: Entity[] = [];

    public get origins(): readonly Entity[] {
        return this._origins;
    }

    public clear(): void {
        this._origins.length = 0;
    }

    public record(origin: Entity): void {
        this._origins.push(origin);
    }
}
