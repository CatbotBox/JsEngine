import {Entity, EntityCommandBuffer, NULL_ENTITY, System, Unchanged} from "../core";
import {Parent, ParentTransform} from "./parent";
import {ComponentLookup} from "../core/componentLookup";
import {EntityCommandBufferSystem} from "../core";
import {TranslationSystemGroup} from "./translationSystemGroup";
import {Children} from "./children";
import {HierarchyLinks} from "./hierarchyLinks";
import {RootDetacher} from "./rootDetacher";

const EARLY_TRANSLATION_PRIORITY = -10;
const READ_ONLY = true;

export class HierarchySyncSystem extends System {
    private _parentQuery = this.createEntityQuery([Children])
    private _childQuery = this.createEntityQuery([Parent])
    private _orphanQuery = this.createEntityQuery([ParentTransform], [Parent])
    private _parentLookup = new ComponentLookup(this, Children)
    private _childLookup = new ComponentLookup(this, Parent)
    private _links = new HierarchyLinks()
    private _detacher = new RootDetacher(this)
    private _pendingChildParentPairs: Entity[] = []

    override systemGroup() {
        return TranslationSystemGroup;
    }

    override priority(): number {
        return EARLY_TRANSLATION_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._parentQuery);
        this.requireAnyForUpdate(this._childQuery);
        this.requireAnyForUpdate(this._orphanQuery);
    }

    onUpdate() {
        this.listPendingChildren();

        this._orphanQuery.stream({}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({entity}) => {
                if (!this.parentWriteIsPending(entity)) this.detach(entity);
            });

        this._parentQuery.stream({write: {children: Children}}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({children, entity}) => this.reconciledChildrenChanged(entity, children) ? undefined : Unchanged);

        this._childQuery.stream({read: {parent: Parent}}, {includeEntity: true, filterLastUpdated: this.lastUpdateStamp})
            .consume(({parent, entity}) => {
                if (this.entityManager.exists(parent.entity)) {
                    this.moveUnder(entity, parent.entity);
                    return;
                }
                if (this.parentWriteIsPending(entity)) return;
                this.commandBuffer().removeComponent(entity, Parent);
                this.detach(entity);
            });
    }

    private reconciledChildrenChanged(parent: Entity, children: Children): boolean {
        const listed = children.children;
        let changed = false;
        for (let i = listed.length - 1; i >= 0; i--) {
            const child = listed[i];
            if (!this.entityManager.exists(child)) {
                children.removeChild(child);
                this._links.unlink(child);
                changed = true;
                continue;
            }
            const link = this._childLookup.tryGetComponent(child, READ_ONLY);
            if (link?.entity === parent) continue;
            if (link === undefined) {
                const linkedHere = this._links.parentOrNull(child) === parent;
                const detaching = linkedHere && this.entityManager.hasComponent(child, ParentTransform);
                if (!detaching) {
                    if (linkedHere) this._links.unlink(child);
                    this.commandBuffer().addComponent(child, new Parent(parent));
                    continue;
                }
            }
            children.removeChildKeepingOrder(child);
            changed = true;
            if (link === undefined) this._links.unlink(child);
            else if (this.entityManager.exists(link.entity)) this.moveUnder(child, link.entity);
        }
        return changed;
    }

    private moveUnder(child: Entity, parent: Entity): void {
        const linked = this._links.parentOrNull(child);
        if (linked !== parent && linked !== NULL_ENTITY) this._parentLookup.tryGetComponent(linked)?.removeChildKeepingOrder(child);
        this.listUnder(child, parent);
        this._links.link(child, parent);
    }

    private listUnder(child: Entity, parent: Entity): void {
        const children = this._parentLookup.tryGetComponent(parent, READ_ONLY);
        if (children !== undefined) {
            if (!children.has(child)) this._parentLookup.tryGetComponent(parent)!.addChild(child);
            return;
        }
        this.commandBuffer().addComponent(parent, new Children());
        this._pendingChildParentPairs.push(child, parent);
    }

    private listPendingChildren(): void {
        const pairs = this._pendingChildParentPairs, count = pairs.length;
        if (count === 0) return;
        for (let i = 0; i < count; i += 2) {
            const child = pairs[i], parent = pairs[i + 1];
            const stillLinked = this.entityManager.exists(child) && this._links.parentOrNull(child) === parent;
            if (stillLinked && this.entityManager.exists(parent)) this.listUnder(child, parent);
        }
        pairs.copyWithin(0, count);
        pairs.length -= count;
    }

    private detach(child: Entity): void {
        const linked = this._links.parentOrNull(child);
        if (linked !== NULL_ENTITY) this._parentLookup.tryGetComponent(linked)?.removeChildKeepingOrder(child);
        this._links.unlink(child);
        this._detacher.detachAsRoot(child, this.commandBuffer());
    }

    private parentWriteIsPending(child: Entity): boolean {
        return this.commandBuffer().hasPendingWrite(child, Parent);
    }

    private commandBuffer(): EntityCommandBuffer {
        return this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    }
}
