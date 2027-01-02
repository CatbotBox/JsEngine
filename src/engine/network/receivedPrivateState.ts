import type {Component, ComponentCtor} from "../core/component";
import {ComponentType} from "../core/componentType";
import {Resource} from "../core/resource";

export class ReceivedPrivateState extends Resource {
    private readonly typeIdsByGhost = new Map<number, Set<number>>();

    public has(ghostId: number, component: ComponentCtor<Component>): boolean {
        return this.typeIdsByGhost.get(ghostId)?.has(ComponentType.of(component).id) === true;
    }

    public note(ghostId: number, {id}: ComponentType<Component>): void {
        const known = this.typeIdsByGhost.get(ghostId);
        if (known === undefined) this.typeIdsByGhost.set(ghostId, new Set([id]));
        else known.add(id);
    }

    public forget(ghostId: number, {id}: ComponentType<Component>): void {
        this.typeIdsByGhost.get(ghostId)?.delete(id);
    }

    public keepOnly(isKnown: (ghostId: number) => boolean): void {
        for (const ghostId of this.typeIdsByGhost.keys()) if (!isKnown(ghostId)) this.typeIdsByGhost.delete(ghostId);
    }

    public clear(): void {
        this.typeIdsByGhost.clear();
    }
}
