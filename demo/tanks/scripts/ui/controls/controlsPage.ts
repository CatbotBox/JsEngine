import {InputDevice, InputMap} from "@jsengine/engine/input";
import {TanksConfig} from "../../../generated/config";
import {TanksMenuAction} from "../menu/menuComponents";
import type {MenuPageContent} from "../menu/menuPage";
import {showMenuText} from "../menu/spawnedMenus";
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
    showText: (world, entities) => {
        const config = world.resources.get(TanksConfig), hud = config.hud, actions = world.resources.get(InputMap).actions;
        showMenuText(world, entities, TanksControlsLabels, controlsLabelsText(config.controls), hud.dimTextRgb);
        for (const {marker, device} of COLUMNS) showMenuText(world, entities, marker, controlsBindingsText(hud.hints, actions, device), hud.textRgb);
    },
};
