import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiScale} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/config";
import type {TanksHudConfig} from "../../generated/config";
import {BOT_TEAM, NO_PLAYER, TankRound} from "../components";
import {playerTintOf} from "../look/playerTints";
import {TanksHud} from "./hudComponents";
import {HudSystem} from "./hudSystem";
import {showUiText, styleUiBox, TextMemo} from "./uiTexts";

const NO_TEXT = "";
const BANNER_BORDER = "double";
const NO_BORDER = "none";
const ROUND_ROWS = {read: {round: TankRound}};

export class BannerSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _rounds = this.createEntityQuery([TankRound]);
    private readonly _text = new TextMemo();
    private _winner = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined) return;
        const config = this.world.resources.get(TanksConfig), look = config.hud;
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        const winner = this._winner, won = winner !== NO_PLAYER, tint = playerTintOf(config, winner);
        if (this._text.isStale(winner)) this._text.remember(winner, this.winText(winner, look));
        showUiText(this.world, hud.banner, this._text.text, tint);
        styleUiBox(this.world, hud.banner, won ? TextColor.packedRgb(look.panelRgb) : TextColor.DEFAULT, won ? BANNER_BORDER : NO_BORDER, TextColor.packedRgb(tint));
        const scale = this.world.entityManager.getComponent<UiScale>(hud.banner, UiScale);
        if (scale !== undefined && scale.scale !== look.bannerScale) scale.scale = look.bannerScale;
    }

    private winText(winner: number, look: TanksHudConfig): string {
        if (winner === NO_PLAYER) return NO_TEXT;
        return winner === BOT_TEAM ? look.botsWinText : formatHudText(look.winFormat, {player: winner});
    }
}
