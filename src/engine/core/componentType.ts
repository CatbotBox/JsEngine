import type {Component} from "./component";
import type {Entity} from "./entity";
import type {EntityWriteOptions} from "./entityWriteOptions";

export type ComponentCtor<T extends Component> = new (...args: any[]) => T;

type ComponentStatics = typeof Component;
type AddCompanions = NonNullable<ComponentStatics["addCompanions"]>;

const OBJECT_BACKED_F32_WIDTH = 0;
const NO_REQUIREMENTS: readonly ComponentCtor<Component>[] = [];

function construct(ctor: ComponentCtor<Component>): Component {
    return new ctor();
}

export class ComponentType<C extends Component = Component> {
    private static _registry = new WeakMap<Function, ComponentType<any>>();
    private static _nextId = 1;
    // noinspection JSUnusedLocalSymbols
    private readonly __brand!: C;

    public readonly id: number;

    public readonly f32Width: number;

    private _hasCompanions: boolean | undefined;
    private _requires: readonly ComponentCtor<Component>[] = NO_REQUIREMENTS;
    private _addCompanions: AddCompanions | undefined;

    private constructor(public readonly ctor: ComponentCtor<C>) {
        this.f32Width = (ctor as unknown as { f32Width?: number }).f32Width ?? OBJECT_BACKED_F32_WIDTH;
        this.id = ComponentType._nextId++;
    }

    static of<T extends Component>(ctor: ComponentCtor<T>): ComponentType<T> {
        let t = this._registry.get(ctor) as ComponentType<T> | undefined;
        if (!t) {
            t = new ComponentType<T>(ctor);
            this._registry.set(ctor, t);
        }
        return t;
    }

    public get hasCompanions(): boolean {
        return this._hasCompanions ?? this.readCompanions();
    }

    public get requires(): readonly ComponentCtor<Component>[] {
        return this.hasCompanions ? this._requires : NO_REQUIREMENTS;
    }

    public get addCompanions(): AddCompanions | undefined {
        return this.hasCompanions ? this._addCompanions : undefined;
    }

    public attachCompanions(entity: Entity, component: C, entityManager: EntityWriteOptions): void {
        if (!this.hasCompanions) return;
        const requires = this._requires;
        if (requires.length === 1) entityManager.addComponent(entity, construct(requires[0]));
        else if (requires.length > 1) entityManager.addComponents(entity, requires.map(construct));
        this._addCompanions?.call(this.ctor, entity, component, entityManager);
    }

    private readCompanions(): boolean {
        const statics = this.ctor as unknown as ComponentStatics;
        this._requires = statics.requires ?? NO_REQUIREMENTS;
        this._addCompanions = statics.addCompanions;
        return this._hasCompanions = this._requires.length > 0 || this._addCompanions !== undefined;
    }
}

export interface F32Backed {
    writeF32(dst: Float32Array, offset: number): void;

    bindF32(rowView: Float32Array): void;

    detachF32(): void;
}

export type ComponentOf<T extends ComponentType<any>> =
    T extends ComponentType<infer C> ? C : never;
