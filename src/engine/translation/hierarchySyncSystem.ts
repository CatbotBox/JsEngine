import {Entity, System, Unchanged} from "../core";
import {Parent, ParentTransform} from "./parent";
import {ComponentLookup} from "../core/componentLookup";
import {commandBufferOf} from "../core";
import {TranslationSystemGroup} from "./translationSystemGroup";
import {Children} from "./children";
import {RootDetacher} from "./rootDetacher";

const READ_ONLY = true;

export class HierarchySyncSystem extends System {
    private _parentQuery = this.createEntityQuery([Children])
    private _childQuery = this.createEntityQuery([Parent])
    private _orphanQuery = this.createEntityQuery([ParentTransform], [Parent])
    private _childLookup = new ComponentLookup(this, Parent)
    private _detacher = new RootDetacher(this)

    override systemGroup() {
        return TranslationSystemGroup;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._parentQuery);
        this.requireAnyForUpdate(this._childQuery);
        this.requireAnyForUpdate(this._orphanQuery);
    }

    onUpdate() {
        this._orphanQuery.stream({}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({entity}) => {
                if (!this.parentWriteIsPending(entity)) this._detacher.detachAsRoot(entity, commandBufferOf(this.world));
            });

        this._parentQuery.stream({write: {children: Children}}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({children, entity}) => this.reconciledListedChildrenChanged(entity, children) ? undefined : Unchanged);

        this._childQuery.stream({read: {parent: Parent}}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({parent, entity}) => {
                if (this.entityManager.exists(parent.entity)) {
                    if (parent.listedUnder !== parent.entity) this.relist(entity, parent);
                    return;
                }
                if (this.parentWriteIsPending(entity)) return;
                const buffer = commandBufferOf(this.world);
                buffer.removeComponent(entity, Parent);
                this._detacher.detachAsRoot(entity, buffer);
            });
    }

    private reconciledListedChildrenChanged(parent: Entity, children: Children): boolean {
        const listed = children.children;
        let changed = false;
        for (let i = listed.length - 1; i >= 0; i--) {
            const child = listed[i];
            if (!this.entityManager.exists(child)) continue;
            const link = this._childLookup.tryGetComponent(child, READ_ONLY);
            if (link === undefined) {
                if (!this.parentWriteIsPending(child)) commandBufferOf(this.world).addComponent(child, new Parent(parent));
                continue;
            }
            if (link.entity === parent) continue;
            children.removeChildKeepingOrder(child);
            changed = true;
        }
        return changed;
    }

    private relist(child: Entity, link: Readonly<Parent>): void {
        if (link.tryListChild(this.world, child)) return;
        commandBufferOf(this.world).setComponent(child, new Parent(link.entity));
    }

    private parentWriteIsPending(child: Entity): boolean {
        return commandBufferOf(this.world).hasPendingWrite(child, Parent);
    }
}
