import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import type {SystemCtor} from "@jsengine/engine/core";
import {particlesOf} from "@jsengine/engine/particles";
import {AfterPhysicsSystemGroup, PhysicsWorld, SphereCollider} from "@jsengine/engine/physics";
import {Ship} from "../player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {reportTeamRun} from "../progress/teamRunReport";
import {isServerHost, presentsEffects} from "../session";
import {playGameOverSound} from "../audio/sounds";
import {breakCombo} from "../fx/killScoring";
import {startHitStop} from "../fx/impactFeel";
import {bossOf} from "../bosses/bossActions";
import {BombSystem} from "./bombSystem";
import {liveEnemyOf, removeEnemy, spendShot} from "./enemyDamage";

const SHIP_PLANE_Z = 0;
const NEXT_COUNT = 1;
const CONTACT_ROWS = {read: {collider: SphereCollider}, write: {ship: Ship}};

export class ShipContactSystem extends System {
    private _ships = this.createEntityQuery([Ship, SphereCollider]);
    private _state!: SwarmState;
    private _physics!: PhysicsWorld;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BombSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        this._state = state;
        this._physics = this.world.resources.get(PhysicsWorld);
        this._ships.stream(CONTACT_ROWS).consume(({collider, ship}) => {
            if (this._state.phase !== SwarmPhase.Playing || ship.invulnerableRemainingMs > 0) return Unchanged;
            return this.touchesEnemy(ship, collider.radiusUnits) ? undefined : Unchanged;
        });
    }

    private touchesEnemy(ship: Ship, radiusUnits: number): boolean {
        const physics = this._physics;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, radiusUnits);
        const hits = physics.hits;
        const buffer = commandBufferOf(this.world);
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy !== undefined) {
                if (bossOf(this.world, entity) === undefined) removeEnemy(buffer, this.world, entity, enemy);
            } else if (!spendShot(buffer, this.world, entity)) continue;
            this.loseLife(this._state, this.world.resources.get(SwarmConfig), ship);
            return true;
        }
        return false;
    }

    private loseLife(state: SwarmState, config: SwarmConfig, ship: Ship): void {
        const world = this.world, effects = presentsEffects(world), feel = config.feel;
        state.lives--;
        ship.hitsTaken += NEXT_COUNT;
        breakCombo(state);
        if (effects) {
            rumbleEveryPad(world, config.shipHitRumble);
            startHitStop(state, feel.hitStop.lifeLostMs);
        }
        if (state.lives > 0) {
            ship.invulnerableRemainingMs = config.ship.invulnerabilityMs;
            if (!effects) return;
            shakeCamera(world, feel.shake.lifeLost);
            particlesOf(world).burst(config.effects.shipHit, ship.xUnits, ship.yUnits);
            return;
        }
        state.phase = SwarmPhase.GameOver;
        if (isServerHost(world)) reportTeamRun(world, state);
        if (!effects) return;
        shakeCamera(world, feel.shake.gameOver);
        playGameOverSound(world);
        particlesOf(world).burst(config.effects.shipDestroyed, ship.xUnits, ship.yUnits);
    }
}
