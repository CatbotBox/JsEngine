import {Component, NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import type {DecalConfig} from "../../generated/resources";
import {TANKS_CATEGORY} from "../components";
import {TANKS_CONFIG_FILE} from "../session";

export const DecalKind = {
    TreadMark: 0,
    Scorch: 1,
    WallMark: 2,
    Splinters: 3,
} as const;

export type DecalKind = typeof DecalKind[keyof typeof DecalKind];

const DECAL_PREFAB_FIELD = "TanksConfig.effects.*.prefab";
const FIRST_SLOT = 0;
const NO_PLACEMENTS = 0;
const NO_AGE = 0;
const NO_DECALS = 0;
const NEVER_SPAWNED_FRAME = -1;
const UNPLACED_VALUE = 0;
const FULL_OPACITY = 1;

export class Decal extends Component {
    public static readonly category = TANKS_CATEGORY;

    public kind: Int = DecalKind.TreadMark;
    public slot: Int = FIRST_SLOT;
    public placement: Int = NO_PLACEMENTS;
    public ageMs = NO_AGE;
    public fadeMs = NO_AGE;
    public opacity = FULL_OPACITY;
}

export class DecalPool {
    public readonly xs: number[] = [];
    public readonly ys: number[] = [];
    public readonly rgbs: Color[] = [];
    public readonly opacities: number[] = [];
    public readonly fadesMs: number[] = [];
    public readonly images: (SpriteImage | undefined)[] = [];
    public readonly placements: number[] = [];
    private readonly _entities: Entity[] = [];
    private readonly _spawnFrames: number[] = [];
    private _next = FIRST_SLOT;

    public constructor(public readonly kind: DecalKind) {
    }

    public get slotCount(): number {
        return this._entities.length;
    }

    public place(world: World, buffer: EntityCommandBuffer, config: DecalConfig, x: number, y: number, fineImageOrNone?: SpriteImage): void {
        if (config.maxDecals <= NO_DECALS) return;
        if (this._next >= config.maxDecals) this._next = FIRST_SLOT;
        const slot = this._next++;
        if (slot === this._entities.length) this.addSlot();
        this.xs[slot] = x;
        this.ys[slot] = y;
        this.rgbs[slot] = config.rgb;
        this.opacities[slot] = config.opacity;
        this.fadesMs[slot] = config.fadeMs;
        this.images[slot] = fineImageOrNone;
        this.placements[slot]++;
        if (this.isLive(world, slot)) return;
        this._entities[slot] = this.spawn(world, buffer, config, slot);
        this._spawnFrames[slot] = world.time.frameCount;
    }

    public owns(entity: Entity, slot: number): boolean {
        return this._entities[slot] === entity;
    }

    public takeBack(entity: Entity, {slot, placement, fadeMs, opacity}: Readonly<Decal>, {x, y}: Readonly<LocalPosition>, {tint, image}: Readonly<Sprite>): boolean {
        while (this.slotCount <= slot) this.addSlot();
        if (this.placements[slot] !== NO_PLACEMENTS) return false;
        this._entities[slot] = entity;
        this.xs[slot] = x;
        this.ys[slot] = y;
        this.rgbs[slot] = tint;
        this.opacities[slot] = opacity;
        this.fadesMs[slot] = fadeMs;
        this.images[slot] = image;
        this.placements[slot] = placement;
        this._next = this.slotCount;
        return true;
    }

    private isLive(world: World, slot: number): boolean {
        const entity = this._entities[slot];
        return this._spawnFrames[slot] === world.time.frameCount || world.entityManager.exists(entity);
    }

    private addSlot(): void {
        this._entities.push(NULL_ENTITY);
        this._spawnFrames.push(NEVER_SPAWNED_FRAME);
        this.xs.push(UNPLACED_VALUE);
        this.ys.push(UNPLACED_VALUE);
        this.rgbs.push(Color.BLACK);
        this.opacities.push(UNPLACED_VALUE);
        this.fadesMs.push(UNPLACED_VALUE);
        this.images.push(undefined);
        this.placements.push(NO_PLACEMENTS);
    }

    private spawn(world: World, buffer: EntityCommandBuffer, config: DecalConfig, slot: number): Entity {
        const spawned = world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(config.prefab, DECAL_PREFAB_FIELD, TANKS_CONFIG_FILE));
        const position = spawned.rootComponent(LocalPosition), sprite = spawned.rootComponent(Sprite), decal = spawned.rootComponent(Decal);
        position.x = this.xs[slot];
        position.y = this.ys[slot];
        sprite.tint = config.rgb;
        sprite.opacity = config.opacity;
        if (this.images[slot] !== undefined) sprite.image = this.images[slot];
        decal.kind = this.kind;
        decal.slot = slot;
        decal.placement = this.placements[slot];
        decal.fadeMs = config.fadeMs;
        decal.opacity = config.opacity;
        return spawned.root;
    }
}

export class Decals extends Resource {
    public readonly pools: readonly DecalPool[] = [new DecalPool(DecalKind.TreadMark), new DecalPool(DecalKind.Scorch), new DecalPool(DecalKind.WallMark), new DecalPool(DecalKind.Splinters)];

    public of(kind: number): DecalPool {
        return this.pools[kind];
    }
}
