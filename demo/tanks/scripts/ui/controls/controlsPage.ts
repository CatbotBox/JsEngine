import {InputDevice, InputMap} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {TanksConfig} from "../../../generated/resources";
import {TanksMenuAction} from "../menu/menuComponents";
import type {MenuPageContent} from "../menu/menuPage";
import {TanksControlsKeys, TanksControlsLabels, TanksControlsPad, TanksControlsTouch} from "./controlsComponents";
import {controlsBindingsText, controlsLabelsText} from "./controlsText";

const COLUMNS = [
    {marker: TanksControlsKeys, device: InputDevice.Keyboard},
    {marker: TanksControlsPad, device: InputDevice.Gamepad},
    {marker: TanksControlsTouch, device: InputDevice.Touch},
] as const;

export const CONTROLS_PAGE: MenuPageContent = {
    prefabField: "TanksConfig.menu.controlsPrefab",
    closeAction: TanksMenuAction.CloseControls,
    prefabOf: menu => menu.controlsPrefab,
    showText: (world, menu) => {
        const config = world.resources.get(TanksConfig), hud = config.hud, actions = world.resources.get(InputMap).actions;
        menu.write(TanksControlsLabels, controlsLabelsText(config.controls), TextColor.packedRgb(hud.dimTextRgb));
        for (const {marker, device} of COLUMNS) menu.write(marker, controlsBindingsText(hud.hints, actions, device), TextColor.packedRgb(hud.textRgb));
    },
};
