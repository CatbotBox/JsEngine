import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import {InputMap} from "@jsengine/engine/input";
import {formatHudLines} from "@jsengine/engine/ui";
import {TanksConfig} from "../../../generated/config";
import {isConnectingClient} from "../../session";
import {controlValuesOf} from "../../hud/controlsText";
import {showUiText} from "../../hud/uiTexts";
import {TanksTitle} from "./titleComponents";

const LINE_SEPARATOR = "\n";

function bestRunTextOf(config: TanksConfig): string {
    return config.hud.title.recordsPlaceholder;
}

export class TanksTitleTextSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private _shownTitle: Readonly<TanksTitle> | undefined;
    private _shownMap: InputMap | undefined;
    private _shownConnecting: boolean | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._titles);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton({title: TanksTitle}, INCLUDING_DISABLED)?.title;
        const map = this.world.resources.tryGet(InputMap), connecting = isConnectingClient(this.world);
        if (title === undefined || map === undefined || (title === this._shownTitle && map === this._shownMap && connecting === this._shownConnecting)) return;
        this._shownTitle = title;
        this._shownMap = map;
        this._shownConnecting = connecting;
        const config = this.world.resources.get(TanksConfig), hud = config.hud, text = hud.title;
        showUiText(this.world, title.logo, text.logoLines.join(LINE_SEPARATOR), text.logoRgb);
        showUiText(this.world, title.hints, formatHudLines(text.hintLines, controlValuesOf(map, hud)).join(LINE_SEPARATOR), hud.dimTextRgb);
        showUiText(this.world, title.records, bestRunTextOf(config), hud.textRgb);
        showUiText(this.world, title.status, connecting ? hud.connectingStatus : text.joinHint, hud.dimTextRgb);
    }
}
