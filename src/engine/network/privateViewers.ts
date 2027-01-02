import type {Component, ComponentCtor} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {NetworkLink} from "./networkLink";
import type {NetworkServerConnection} from "./networkServer";

type Viewer = Pick<NetworkServerConnection, "id" | "link">;

export interface PrivateView {
    readonly link: NetworkLink;
    readonly entity: Entity;
    readonly type: ComponentType<Component>;
    readonly serial: number;
}

export const OWNER_SERIAL = 0;

const FIRST_VIEW_SERIAL = 1;
const NO_VIEWS: readonly PrivateView[] = [];

export class PrivateViewers extends Resource {
    private nextSerial = FIRST_VIEW_SERIAL;
    private readonly viewsByConnection = new Map<number, readonly PrivateView[]>();
    private readonly changed = new Set<number>();

    public viewsOf({id, link}: Viewer): readonly PrivateView[] {
        const views = this.viewsByConnection.get(id) ?? NO_VIEWS;
        return views.every(view => view.link === link) ? views : views.filter(view => view.link === link);
    }

    public isShown(viewer: Viewer, entity: Entity, {id: typeId}: ComponentType<Component>): boolean {
        return this.viewsOf(viewer).some(view => view.entity === entity && view.type.id === typeId);
    }

    public show(viewer: Viewer, entity: Entity, component: ComponentCtor<Component>): void {
        const type = ComponentType.of(component);
        if (this.isShown(viewer, entity, type)) return;
        this.viewsByConnection.set(viewer.id, [...this.viewsOf(viewer), {link: viewer.link, entity, type, serial: this.nextSerial++}]);
        this.changed.add(viewer.id);
    }

    public hide({id}: Pick<Viewer, "id">, entity: Entity, component: ComponentCtor<Component>): void {
        const type = ComponentType.of(component), views = this.viewsByConnection.get(id) ?? NO_VIEWS, left = views.filter(view => view.entity !== entity || view.type.id !== type.id);
        if (left.length === views.length) return;
        if (left.length === 0) this.viewsByConnection.delete(id);
        else this.viewsByConnection.set(id, left);
        this.changed.add(id);
    }

    public takeChanged(connectionId: number): boolean {
        return this.changed.delete(connectionId);
    }

    public keepOnly(isConnected: (connectionId: number) => boolean): void {
        for (const id of this.viewsByConnection.keys()) if (!isConnected(id)) this.viewsByConnection.delete(id);
        for (const id of this.changed) if (!isConnected(id)) this.changed.delete(id);
    }
}
