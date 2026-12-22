import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {GamepadAxis, GamepadButton, Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {Velocity} from "../../../src/engine/motion";
import {LocalPosition} from "../../../src/engine/translation";
import {SphereCollider} from "../../../src/engine/physics";
import {nodePlatform} from "../../../src/hosts/terminal";
import {BombShockwave, Bullet, Spark} from "../../../demo/swarm/scripts/combat/combatComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmEffect} from "../../../demo/swarm/scripts/fx/fxComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmState} from "../../../demo/swarm/generated/config";
import {PrefabSpawner} from "../../../src/engine/scene";
import type {PrefabAsset} from "../../../src/engine/scene";
import {Sprite} from "../../../src/engine/rendering/2d";
import {SpriteAnimator} from "../../../src/engine/animation";
import type {SpriteAnimation} from "../../../src/engine/animation";
import {seededSwarmFiles} from "../demoFrameHashLaunch";
import {FRAME_MS, NO_KEYS, OCTANTS, STICK_AT_REST} from "./testConstants";

const SEED = 20261113;
const FRAMES_PER_SECOND = 60;
const MAX_WAIT_FRAMES = 90 * FRAMES_PER_SECOND;
const ALIGN_TOLERANCE_UNITS = 1;
const OCTANT_RAD = Math.PI / 4;
const PAD = 0;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const PRESSED = true;
const NOT_PRESSED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;

const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];
const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];

function octantOf(dx: number, dy: number): number {
    return ((Math.round(Math.atan2(dy, dx) / OCTANT_RAD) % OCTANTS) + OCTANTS) % OCTANTS;
}

interface EnemyOffset {
    readonly dx: number;
    readonly dy: number;
    readonly distance: number;
    readonly radius: number;
}

function swarmQueries(world: DebugWorld) {
    return {
        enemies: new EntityQuery(world, [Enemy, LocalPosition, SphereCollider]),
        ship: new EntityQuery(world, [Ship, SphereCollider]),
        bullets: new EntityQuery(world, [Bullet]),
        bulletVelocities: new EntityQuery(world, [Bullet, Velocity]),
        sparks: new EntityQuery(world, [Spark]),
        shockwaves: new EntityQuery(world, [BombShockwave]),
        swarmEffects: new EntityQuery(world, [SwarmEffect]),
        animations: new EntityQuery(world, [SpriteAnimator, LocalPosition]),
        shipSprite: new EntityQuery(world, [Ship, Sprite]),
    };
}

interface ShownAnimation {
    readonly x: number;
    readonly y: number;
}

function animationOf(world: DebugWorld, prefab: PrefabAsset | undefined): SpriteAnimation | undefined {
    if (prefab === undefined) return undefined;
    return world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(SpriteAnimator)?.animation;
}

export class SwarmDriver {
    public readonly input: Input;
    public readonly state: SwarmState;
    private readonly queries: ReturnType<typeof swarmQueries>;
    private held = new Set<Key>();

    public constructor(private readonly world: DebugWorld, private readonly afterStep: () => void) {
        this.input = world.resources.getOrCreate(Input);
        this.state = world.resources.get(SwarmState);
        this.queries = swarmQueries(world);
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.afterStep();
        }
    }

    public runUntil(done: () => boolean, beforeEachStep: () => void, afterEachStep: () => void = () => undefined): boolean {
        for (let frame = 0; frame < MAX_WAIT_FRAMES; frame++) {
            if (done()) return true;
            beforeEachStep();
            this.step();
            afterEachStep();
        }
        return done();
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.input.enqueue({type: "keyUp", key, ...modifiers});
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public connectPad(): void {
        this.input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapPad(button: GamepadButton): void {
        this.input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS});
        this.input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: NOT_PRESSED, value: NO_PRESS});
    }

    public tiltStick(axis: GamepadAxis, value: number): void {
        this.input.enqueue({type: "gamepadAxis", pad: PAD, axis, value});
    }

    public ship(): Ship {
        return this.queries.ship.getSingleton({ship: Ship}).ship as Ship;
    }

    public stickTravelX(value: number, frames: number): number {
        const startX = this.ship().xUnits;
        this.tiltStick(GamepadAxis.LeftX, value);
        this.step(frames);
        this.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
        this.step();
        return Math.abs(this.ship().xUnits - startX);
    }

    public bulletHeadings(): number[] {
        const headings: number[] = [];
        this.queries.bulletVelocities.stream({read: {velocity: Velocity}}).forEach(({velocity}) => {
            headings.push(Math.atan2(velocity.yUnitsPerSecond, velocity.xUnitsPerSecond));
        });
        return headings;
    }

    public enemyCount(): number {
        return this.queries.enemies.enabledEntityCount();
    }

    public bulletCount(): number {
        return this.queries.bullets.enabledEntityCount();
    }

    public sparkCount(): number {
        return this.queries.sparks.enabledEntityCount();
    }

    public shockwaveCount(): number {
        return this.queries.shockwaves.enabledEntityCount();
    }

    public swarmEffectCount(): number {
        return this.queries.swarmEffects.enabledEntityCount();
    }

    public animationCount(): number {
        return this.queries.animations.enabledEntityCount();
    }

    public animationsOf(prefab: PrefabAsset | undefined): ShownAnimation[] {
        const wanted = animationOf(this.world, prefab);
        const shown: ShownAnimation[] = [];
        if (wanted === undefined) return shown;
        this.queries.animations.stream({read: {animator: SpriteAnimator, position: LocalPosition}}).forEach(({animator, position}) => {
            if (animator.animation === wanted) shown.push({x: position.x, y: position.y});
        });
        return shown;
    }

    public shipOpacity(): number | undefined {
        return this.queries.shipSprite.tryGetSingleton({sprite: Sprite})?.sprite.opacity;
    }

    public shipPosition(): {x: number, y: number} {
        const ship = this.ship();
        return {x: ship.xUnits, y: ship.yUnits};
    }

    public enemyOffsets(): EnemyOffset[] {
        const ship = this.ship(), shipX = ship.xUnits, shipY = ship.yUnits;
        const offsets: EnemyOffset[] = [];
        this.queries.enemies.stream({read: {enemy: Enemy, position: LocalPosition, collider: SphereCollider}}).forEach(({enemy, position, collider}) => {
            if (enemy.hitPoints <= 0) return;
            const dx = position.x - shipX, dy = position.y - shipY;
            offsets.push({dx, dy, distance: Math.hypot(dx, dy), radius: collider.radiusUnits});
        });
        return offsets;
    }

    public nearestEnemy(): EnemyOffset | undefined {
        let nearest: EnemyOffset | undefined;
        for (const offset of this.enemyOffsets()) if (nearest === undefined || offset.distance < nearest.distance) nearest = offset;
        return nearest;
    }

    public enemiesWithin(radius: number): number {
        return this.enemyOffsets().filter(offset => offset.distance < radius).length;
    }

    public enemiesTouchingShip(): number {
        const shipRadius = this.queries.ship.getSingleton({collider: SphereCollider}).collider.radiusUnits;
        return this.enemyOffsets().filter(offset => offset.distance <= shipRadius + offset.radius).length;
    }

    public aimAtNearest(): void {
        const target = this.nearestEnemy();
        if (target === undefined) {
            this.hold(NO_KEYS);
            return;
        }
        const octant = octantOf(target.dx, target.dy);
        const directionX = Math.cos(octant * OCTANT_RAD), directionY = Math.sin(octant * OCTANT_RAD);
        const along = target.dx * directionX + target.dy * directionY;
        const offAxisX = target.dx - along * directionX, offAxisY = target.dy - along * directionY;
        const keys = [...FIRE_KEYS_BY_OCTANT[octant]];
        if (Math.hypot(offAxisX, offAxisY) > ALIGN_TOLERANCE_UNITS) keys.push(...MOVE_KEYS_BY_OCTANT[octantOf(offAxisX, offAxisY)]);
        this.hold(keys);
    }

    public ramNearest(): void {
        const target = this.nearestEnemy();
        this.hold(target === undefined ? NO_KEYS : MOVE_KEYS_BY_OCTANT[octantOf(target.dx, target.dy)]);
    }
}

export function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate});
}
