import {commandBufferOf, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TextSprite} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {ScorePopup} from "./fxComponents";
import {Ship} from "../player/shipComponents";
import {SwarmConfig} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {ShipContactSystem} from "../combat/shipContactSystem";
import {KillEffects, PopupAnchor} from "./popups";

const NO_OFFSET = 0;
const POPUP_PREFAB_FIELD = "SwarmConfig.feel.popups.prefab";
const OWN_SHIP_ROWS = {read: {position: LocalPosition}, optional: {owner: GhostOwner}};

export class ScorePopupSystem extends System {
    private _popups = this.createEntityQuery([ScorePopup]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _localOwner = NO_GHOST_OWNER;
    private _shipX = NO_OFFSET;
    private _shipY = NO_OFFSET;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(KillEffects);
    }

    onUpdate(): void {
        const effects = this.world.resources.get(KillEffects);
        if (effects.pendingPopups === 0) return;
        const config = this.world.resources.get(SwarmConfig).feel.popups;
        const prefab = requirePrefab(config.prefab, POPUP_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        this.findLocalShip();
        let live = this._popups.enabledEntityCount();
        for (let i = 0; i < effects.pendingPopups && live < config.maxLive; i++) {
            const anchoredToShip = effects.popupAnchors[i] === PopupAnchor.LocalShip;
            const spawned = spawner.spawn(buffer, prefab);
            const text = spawned.rootComponent(TextSprite);
            text.image = [effects.popupTexts[i]];
            text.foreground = effects.popupColors[i];
            const position = spawned.rootComponent(LocalPosition);
            position.x = effects.popupXs[i] + (anchoredToShip ? this._shipX : NO_OFFSET);
            position.y = effects.popupYs[i] + (anchoredToShip ? this._shipY : NO_OFFSET);
            live++;
        }
        effects.clearPopups();
    }

    private findLocalShip(): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._ships.stream(OWN_SHIP_ROWS).consume(({position, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
            this._shipX = position.x;
            this._shipY = position.y;
        });
    }
}
