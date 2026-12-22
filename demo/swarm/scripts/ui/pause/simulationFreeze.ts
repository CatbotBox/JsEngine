import type {System, SystemCtor, World} from "@jsengine/engine/core";
import {SpriteAnimationSystem} from "@jsengine/engine/animation";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AugmentPickSystem} from "../../augments/augmentPickSystem";
import {BossBoundsSystem} from "../../bosses/bossBoundsSystem";
import {BossPhaseSystem} from "../../bosses/bossPhaseSystem";
import {BossLookSystem} from "../../bosses/bossLookSystem";
import {ExplosionChainSystem} from "../../bosses/explosionChainSystem";
import {HiveQueenSystem} from "../../bosses/hiveQueen";
import {JuggernautSystem} from "../../bosses/juggernaut";
import {TwinLancerSystem} from "../../bosses/twinLancers";
import {HomingSystem} from "../../combat/homingSystem";
import {RicochetSystem} from "../../combat/ricochetSystem";
import {BombSystem} from "../../combat/bombSystem";
import {BulletHitSystem} from "../../combat/bulletHitSystem";
import {ShipContactSystem} from "../../combat/shipContactSystem";
import {SparkFadeSystem} from "../../combat/sparkFadeSystem";
import {DasherLookSystem} from "../../enemies/dasherLookSystem";
import {DasherSystem} from "../../enemies/dasherSystem";
import {ScatterSystem} from "../../enemies/scatterSystem";
import {SpitterSystem} from "../../enemies/spitterSystem";
import {WeaverSystem} from "../../enemies/weaverSystem";
import {EnemySeekSystem} from "../../enemies/enemySeekSystem";
import {GameFeelSystem} from "../../fx/gameFeelSystem";
import {HitFlashSystem} from "../../fx/hitFlashSystem";
import {ScorePopupSystem} from "../../fx/scorePopupSystem";
import {SwarmLifetimeSystem} from "../../flow/lifetimeSystem";
import {SwarmMotionSystem} from "../../flow/motionSystem";
import {AimMarkerSystem} from "../../player/aimMarkerSystem";
import {WaveSystem} from "../../waves/waveSystem";

function frozenSystems(): readonly SystemCtor<System>[] {
    return [
        WaveSystem, EnemySeekSystem, DasherSystem, DasherLookSystem, WeaverSystem, SpitterSystem, ScatterSystem,
        HiveQueenSystem, JuggernautSystem, TwinLancerSystem, BossPhaseSystem, BossBoundsSystem, BossLookSystem, ExplosionChainSystem,
        SwarmMotionSystem, SwarmLifetimeSystem, SparkFadeSystem, RicochetSystem, HomingSystem, BulletHitSystem, BombSystem, ShipContactSystem,
        GameFeelSystem, HitFlashSystem, ScorePopupSystem, AugmentPickSystem, AimMarkerSystem, PredictedSimulationGroup, SpriteAnimationSystem,
    ];
}

export class SimulationFreeze {
    private readonly _heldSystems = new Map<System, boolean>();
    private _frozen = false;

    public apply(world: World, frozen: boolean): void {
        if (frozen === this._frozen) return;
        this._frozen = frozen;
        if (!frozen) {
            for (const [system, enabled] of this._heldSystems) system.enabled = enabled;
            this._heldSystems.clear();
            return;
        }
        for (const ctor of frozenSystems()) {
            const system = world.tryGetSystem(ctor);
            if (system === undefined || this._heldSystems.has(system)) continue;
            this._heldSystems.set(system, system.enabled);
            system.enabled = false;
        }
    }
}
