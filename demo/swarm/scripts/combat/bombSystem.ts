import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, PhysicsWorld} from "@jsengine/engine/physics";
import {Ship, ShipCommand} from "../player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {presentsEffects} from "../session";
import {playBombSound} from "../audio/sounds";
import {shipLoadoutOf} from "../augments/shipLoadouts";
import {KillCause, scoreKill} from "../fx/killScoring";
import {presentBombPopup} from "../fx/popups";
import {startHitStop} from "../fx/impactFeel";
import {bossOf} from "../bosses/bossActions";
import {BulletHitSystem} from "./bulletHitSystem";
import {liveEnemyOf, removeEnemy, spendShot, woundEnemy} from "./enemyDamage";
import {spawnShockwave} from "./combatEffects";

const SHIP_PLANE_Z = 0;
const NEXT_COUNT = 1;
const BOMB_ROWS = {write: {ship: Ship, command: ShipCommand}};

export class BombSystem extends System {
    private _ships = this.createEntityQuery([Ship, ShipCommand]);
    private _state!: SwarmState;
    private _buffer!: EntityCommandBuffer;
    private _physics!: PhysicsWorld;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BulletHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        this._state = this.world.resources.get(SwarmState);
        this._physics = this.world.resources.get(PhysicsWorld);
        this._buffer = commandBufferOf(this.world);
        this._ships.stream(BOMB_ROWS).consume(({ship, command}) => {
            if (command.bombPresses === command.appliedBombPresses) return Unchanged;
            command.appliedBombPresses = command.bombPresses;
            if (this._state.phase === SwarmPhase.Playing && this._state.bombs > 0) this.detonate(ship);
            return undefined;
        });
    }

    private detonate(ship: Ship): void {
        const state = this._state, world = this.world, buffer = this._buffer, physics = this._physics;
        state.bombs--;
        ship.bombsDropped += NEXT_COUNT;
        const effects = presentsEffects(world), config = world.resources.get(SwarmConfig);
        if (effects) {
            playBombSound(world);
            rumbleEveryPad(world, config.bombRumble);
        }
        const radius = shipLoadoutOf(world, ship.model).bombRadiusUnits, bossDamage = config.bosses.bombDamage;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, radius);
        const hits = physics.hits;
        let points = 0, kills = 0;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(world, entity);
            if (enemy === undefined) {
                spendShot(buffer, world, entity);
                continue;
            }
            if (enemy.hitPoints > bossDamage && bossOf(world, entity) !== undefined) {
                enemy.hitPoints -= bossDamage;
                woundEnemy(world, entity, enemy);
                continue;
            }
            points += scoreKill(world, state, entity, enemy, KillCause.Bomb);
            kills++;
            removeEnemy(buffer, world, entity, enemy);
        }
        if (!effects) return;
        const feel = config.feel;
        startHitStop(state, feel.hitStop.bombMs);
        shakeCamera(world, feel.shake.bomb);
        presentBombPopup(world, points, kills, ship.xUnits, ship.yUnits);
        spawnShockwave(buffer, world, ship.xUnits, ship.yUnits, radius);
    }
}
