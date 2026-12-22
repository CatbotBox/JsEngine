import {Component, Entity, NULL_ENTITY} from "../core";
import {ComponentType} from "../core/componentType";
import type {F32Backed} from "../core/componentType";
import {EntityWriteOptions} from "../core/entityWriteOptions";
import {getOwner} from "../core/ownership";
import type {World} from "../core/world";
import {listChildReturningListed, unlistChild} from "./childrenLists";
import {LocalToWorld} from "./localToWorld";
import {ReadonlyVec16} from "../math/types/vec";
import {Children} from "./children";

export class ParentTransform extends Component implements F32Backed {
    static readonly f32Width = LocalToWorld.f32Width;

    private _transform: LocalToWorld = new LocalToWorld();

    public get transform() {
        return this._transform.matrix;
    }

    public set transform(transform: ReadonlyVec16) {
        this._transform.matrix = transform;
    }

    public constructor() {
        super();
    }

    writeF32(dst: Float32Array, offset: number): void {
        this._transform.writeF32(dst, offset);
    }

    bindF32(rowView: Float32Array): void {
        this._transform.bindF32(rowView);
    }

    detachF32(): void {
        this._transform.detachF32();
    }
}

export class Parent extends Component {
    static readonly requires = [ParentTransform];

    private _listedUnder: Entity = NULL_ENTITY;

    public constructor(public entity: Entity, private _siblingIndexOrLast: number | undefined = undefined) {
        super();
    }

    public get listedUnder(): Entity {
        return this._listedUnder;
    }

    static addCompanions(entity: Entity, component: Parent, entityManager: EntityWriteOptions) {
        entityManager.addComponent(component.entity, new Children());
    }

    static onAdded(world: World, child: Entity, component: Parent): void {
        component.tryListChild(world, child);
    }

    static onRemoved(world: World, child: Entity, component: Parent): void {
        const current = attachedParentOf(world, child);
        if (current === component) return;
        if (current !== undefined && current.tookOverListingFrom(component)) return;
        component.unlistChild(world, child);
    }

    public tryListChild(world: World, child: Entity): boolean {
        if (this._listedUnder !== NULL_ENTITY && this._listedUnder !== this.entity) this.unlistChild(world, child);
        if (!listChildReturningListed(world, this.entity, child, this._siblingIndexOrLast)) return false;
        this._listedUnder = this.entity;
        this._siblingIndexOrLast = undefined;
        return true;
    }

    private unlistChild(world: World, child: Entity): void {
        const listedUnder = this._listedUnder;
        if (listedUnder === NULL_ENTITY) return;
        this._listedUnder = NULL_ENTITY;
        unlistChild(world, listedUnder, child);
    }

    private tookOverListingFrom(previous: Parent): boolean {
        if (this._listedUnder !== NULL_ENTITY || previous._listedUnder !== this.entity) return false;
        this._listedUnder = previous._listedUnder;
        previous._listedUnder = NULL_ENTITY;
        return true;
    }
}

const PARENT_TYPE = ComponentType.of(Parent);

function attachedParentOf(world: World, child: Entity): Parent | undefined {
    const archetype = getOwner(world, child);
    const column = archetype?.getColumn(PARENT_TYPE);
    if (archetype === undefined || column === undefined) return undefined;
    const row = archetype.getIndexOfEntity(child);
    return row === undefined ? undefined : column.get(row) as Parent;
}