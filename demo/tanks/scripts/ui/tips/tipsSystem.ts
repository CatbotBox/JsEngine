import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {isSolo, TANKS_CONFIG_FILE} from "../../session";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo} from "../../hud/uiTexts";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {SimulationFreezeSystem} from "../../flow/freezeSystem";
import {markTipsSeen, tanksProgressOf} from "../../progress/progress";
import {FIRST_WAVE} from "../../survival/survivalWaves";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksMenuButton, TanksMenuHeading, TanksMenuHighlight, TanksMenuNote} from "../menu/menuComponents";

const TIPS_PREFAB_FIELD = "TanksConfig.menu.tipsPrefab";
const FIRST_STAGE = 0;

function dismisses(event: InputEvent): boolean {
    return (event.type === "keyDown" && !event.repeat) || event.type === "pointerDown" || (event.type === "gamepadButton" && event.pressed);
}

export class TanksTipsSystem extends System {
    private readonly _hints = new ControlHintValues();
    private readonly _noteText = new HudTextMemo();
    private readonly _dismissText = new HudTextMemo();
    private readonly _panel = new GameMenu(this.world, TanksMenuButton);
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
        if (this._panel.isOpen) {
            if (!playing) this._panel.close();
            else if (this.world.resources.get(Input).events.some(dismisses)) this.dismiss();
            else this.showTexts();
            return;
        }
        if (playing && state.stage === FIRST_STAGE && state.wave === FIRST_WAVE && !state.paused && !tanksProgressOf(this.world).seenTips) this.open(state);
    }

    private open(state: TanksState): void {
        this._panel.open(requirePrefab(this.world.resources.get(TanksConfig).menu.tipsPrefab, TIPS_PREFAB_FIELD, TANKS_CONFIG_FILE));
        state.paused = true;
    }

    private dismiss(): void {
        markTipsSeen(this.world);
        this._panel.close();
        this._unpausePending = true;
    }

    private showTexts(): void {
        const config = this.world.resources.get(TanksConfig), tips = config.tips, hud = config.hud;
        const values = this._hints.of(this.world);
        this._panel.write(TanksMenuHeading, tips.heading, TextColor.packedRgb(tips.headingRgb));
        this._panel.write(TanksMenuNote, this._noteText.formattedLines(tips.lines, values), TextColor.packedRgb(hud.textRgb));
        this._panel.write(TanksMenuHighlight, this._dismissText.formatted(tips.dismissHint, values), TextColor.packedRgb(hud.dimTextRgb));
    }
}
