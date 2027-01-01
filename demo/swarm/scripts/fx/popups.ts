import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig} from "../../generated/resources";
import {killPointsOf} from "../flow/runOptions";

const NO_OFFSET = 0;
const NO_KILLS = 0;

export const PopupAnchor = {
    World: "world",
    LocalShip: "localShip",
} as const;

export type PopupAnchor = typeof PopupAnchor[keyof typeof PopupAnchor];

export class KillEffects extends Resource {
    public readonly popupAnchors: PopupAnchor[] = [];
    public readonly popupXs: number[] = [];
    public readonly popupYs: number[] = [];
    public readonly popupTexts: string[] = [];
    public readonly popupColors: TextColor[] = [];

    public get pendingPopups(): number {
        return this.popupTexts.length;
    }

    public queuePopup(anchor: PopupAnchor, x: number, y: number, text: string, color: TextColor): void {
        this.popupAnchors.push(anchor);
        this.popupXs.push(x);
        this.popupYs.push(y);
        this.popupTexts.push(text);
        this.popupColors.push(color);
    }

    public clearPopups(): void {
        this.popupAnchors.length = 0;
        this.popupXs.length = 0;
        this.popupYs.length = 0;
        this.popupTexts.length = 0;
        this.popupColors.length = 0;
    }
}

function queuePopupText(world: World, anchor: PopupAnchor, x: number, y: number, format: string, values: HudValues, color: TextColor): void {
    world.resources.getOrCreate(KillEffects).queuePopup(anchor, x, y, formatHudText(format, values), color);
}

export function presentKillPopup(world: World, enemy: Enemy, multiplier: number, x: number, y: number): void {
    const popups = world.resources.get(SwarmConfig).feel.popups;
    if (enemy.points < popups.minKillPoints) return;
    queuePopupText(world, PopupAnchor.World, x, y, popups.killFormat, {points: killPointsOf(world, enemy.points, multiplier), multiplier}, popups.killColor);
}

export function presentComboTier(world: World, combo: number, multiplier: number): void {
    const popups = world.resources.get(SwarmConfig).feel.popups;
    queuePopupText(world, PopupAnchor.LocalShip, NO_OFFSET, popups.comboOffsetYUnits, popups.comboFormat, {multiplier, combo}, popups.comboColor);
}

export function presentBombPopup(world: World, points: number, kills: number, x: number, y: number): void {
    if (kills <= NO_KILLS) return;
    const popups = world.resources.get(SwarmConfig).feel.popups;
    queuePopupText(world, PopupAnchor.World, x, y + popups.bombOffsetYUnits, popups.bombFormat, {points, kills}, popups.bombColor);
}
