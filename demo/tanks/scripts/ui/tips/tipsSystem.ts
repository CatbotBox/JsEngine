import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input, InputMap} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {formatHudLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {isSolo} from "../../session";
import {controlValuesOf} from "../../hud/controlsText";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {SimulationFreezeSystem} from "../../flow/freezeSystem";
import {markTipsSeen, tanksProgressOf} from "../../progress/progress";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksMenuHeading, TanksMenuHighlight, TanksMenuNote} from "../menu/menuComponents";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../menu/spawnedMenus";

const TIPS_PREFAB_FIELD = "TanksConfig.menu.tipsPrefab";
const FIRST_STAGE = 0;
const LINE_SEPARATOR = "\n";
const NO_ENTITIES: readonly Entity[] = [];
const NO_CONTROL_VALUES: HudValues = {};

function dismisses(event: InputEvent): boolean {
    switch (event.type) {
        case "keyDown":
            return !event.repeat;
        case "pointerDown":
            return true;
        case "gamepadButton":
            return event.pressed;
        default:
            return false;
    }
}

export class TanksTipsSystem extends System {
    private _entities: readonly Entity[] = NO_ENTITIES;
    private _open = false;
    private _unpausePending = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksPauseMenuSystem, TanksGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SimulationFreezeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), playing = isSolo(this.world) && state.phase === TanksPhase.Playing;
        if (this._unpausePending) {
            this._unpausePending = false;
            if (playing) state.paused = false;
        }
        if (this._open) {
            if (!playing) this.close();
            else if (this.world.resources.get(Input).events.some(dismisses)) this.dismiss();
            else this.showTexts();
            return;
        }
        if (playing && state.stage === FIRST_STAGE && !state.paused && !tanksProgressOf(this.world).seenTips) this.open(state);
    }

    private open(state: TanksState): void {
        this._entities = spawnMenuPrefab(this.world, this.world.resources.get(TanksConfig).menu.tipsPrefab, TIPS_PREFAB_FIELD).entities;
        this._open = true;
        state.paused = true;
    }

    private dismiss(): void {
        markTipsSeen(this.world);
        this.close();
        this._unpausePending = true;
    }

    private close(): void {
        destroyMenuEntities(this.world, this._entities);
        this._entities = NO_ENTITIES;
        this._open = false;
    }

    private showTexts(): void {
        const config = this.world.resources.get(TanksConfig), tips = config.tips, hud = config.hud;
        const map = this.world.resources.tryGet(InputMap), values = map === undefined ? NO_CONTROL_VALUES : controlValuesOf(map, hud);
        showMenuText(this.world, this._entities, TanksMenuHeading, tips.heading, tips.headingRgb);
        showMenuText(this.world, this._entities, TanksMenuNote, formatHudLines(tips.lines, values).join(LINE_SEPARATOR), hud.textRgb);
        showMenuText(this.world, this._entities, TanksMenuHighlight, tips.dismissHint, hud.dimTextRgb);
    }
}
