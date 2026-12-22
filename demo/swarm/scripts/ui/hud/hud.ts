import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UI_SIZE_MODES, UiSize, wholeColumnsIn} from "@jsengine/engine/ui";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {Int} from "@jsengine/engine/scene";
import {Boss} from "../../bosses/bossComponents";
import {Enemy} from "../../enemies/enemyComponents";
import {FIRST_SHIP_MODEL, Ship} from "../../player/shipComponents";
import {SwarmHud} from "./hudComponents";
import {SwarmConfig, SwarmRunOptions, SwarmState} from "../../../generated/config";
import type {ShipModel} from "../../../generated/config";
import {ShipContactSystem} from "../../combat/shipContactSystem";
import {effectivePicksOf} from "../../augments/augmentPicks";
import {difficultyAt, shipModelAt} from "../../flow/runOptions";
import {SwarmArena, swarmUiScaleOf} from "../../arena/arena";
import {screenRowsOf} from "../title/titleLogo";
import {HudFrame} from "./hudValues";
import {HudStatusRow} from "./hudStatusRow";
import {HudBanner} from "./hudBanner";
import {HudBossBar} from "./hudBossBar";

const NO_MAGAZINE = 0;
const UNBOUNDED_COLUMNS = Number.POSITIVE_INFINITY;
const OWN_SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};

export class SwarmHudSystem extends System {
    private _hud = this.createEntityQuery([SwarmHud]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _hudNode: Entity = NULL_ENTITY;
    private readonly _statusRow = new HudStatusRow();
    private readonly _banner = new HudBanner();
    private readonly _bossBar = new HudBossBar();
    private readonly _frame = new HudFrame();
    private _localOwner = NO_GHOST_OWNER;
    private _ownedPicksSource: readonly Int[] | undefined;
    private _ownedPicksModel: ShipModel | undefined;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        this.bindTo(this._hud.tryGetSingleton({hud: SwarmHud})?.hud);
        const frame = this._frame;
        frame.state = this.world.resources.get(SwarmState);
        frame.swarmConfig = this.world.resources.get(SwarmConfig);
        frame.options = this.world.resources.tryGet(SwarmRunOptions);
        this.gatherLocalShip(frame.options?.ship ?? FIRST_SHIP_MODEL);
        const model = shipModelAt(frame.swarmConfig, frame.localModel);
        this.refreshOwnedPicks(model);
        frame.names = {ship: model.name, difficulty: difficultyAt(frame.swarmConfig, frame.state.difficulty).name};
        const uiScale = swarmUiScaleOf(this.world);
        frame.columns = this.hudColumns(uiScale);
        frame.rows = this.hudRows(uiScale);
        this._statusRow.refresh(this.world, frame, this._enemies, frame.columns);
        this._banner.refresh(this.world, frame);
        this._bossBar.refresh(this.world, frame, this._bosses);
    }

    private gatherLocalShip(fallbackModel: number): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._frame.localMagazine = NO_MAGAZINE;
        this._frame.localModel = fallbackModel;
        this._ships.stream(OWN_SHIP_ROWS).consume(({ship, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
            this._frame.localMagazine = ship.magazineShots;
            this._frame.localModel = ship.model;
        });
    }

    private refreshOwnedPicks(model: ShipModel): void {
        const frame = this._frame, picks = frame.state.augmentPicks;
        if (picks === this._ownedPicksSource && model === this._ownedPicksModel) return;
        this._ownedPicksSource = picks;
        this._ownedPicksModel = model;
        frame.ownedPicks = effectivePicksOf(frame.swarmConfig, picks, model);
    }

    private bindTo(hud: SwarmHud | undefined): void {
        this._hudNode = hud?.hud ?? NULL_ENTITY;
        this._bossBar.bindTo(hud?.bossBar ?? NULL_ENTITY);
        this._statusRow.bindTo(hud?.status ?? NULL_ENTITY, hud?.stats ?? NULL_ENTITY);
        this._banner.bindTo(hud);
    }

    private hudColumns(uiScale: number): number {
        const size = this.world.entityManager.getComponent<UiSize>(this._hudNode, UiSize);
        if (size !== undefined && size.widthMode === UI_SIZE_MODES.fixed) return wholeColumnsIn(size.width);
        const arena = this.world.resources.tryGet(SwarmArena);
        return arena !== undefined && arena.viewIsOnScreen ? wholeColumnsIn(arena.view.widthUnits / uiScale) : UNBOUNDED_COLUMNS;
    }

    private hudRows(uiScale: number): number {
        const size = this.world.entityManager.getComponent<UiSize>(this._hudNode, UiSize);
        return Math.floor(size !== undefined && size.heightMode === UI_SIZE_MODES.fixed ? size.height : screenRowsOf(this.world, uiScale));
    }
}
