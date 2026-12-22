import type {Entity, World} from "@jsengine/engine/core";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb, WHITE_RGB} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {formatHudText, UiImage} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {HudVitals, SwarmHudConfig} from "../../../generated/config";
import type {SwarmHudVitals} from "./hudComponents";
import {paintLabel, showLabelText, showNode} from "./hudLabels";
import {IconStrips} from "./iconStrips";
import type {StatusSegments} from "./statusLine";

const NO_TEXT = "";
const ONE_ICON = 1;
const FOOTER_GAP_COLUMNS = 5;

export interface VitalsText {
    readonly values: HudValues;
    readonly shown: StatusSegments;
    readonly onLastLife: boolean;
    readonly showsFps: boolean;
    readonly columns: number;
    readonly tagLineWithin: (columns: number) => string;
}

export class HudVitalsView {
    private readonly _icons = new IconStrips();
    private _shown: boolean | undefined;

    public forget(): void {
        this._shown = undefined;
    }

    public setShown(world: World, vitals: SwarmHudVitals, shown: boolean): void {
        if (shown === this._shown) return;
        this._shown = shown;
        for (const node of [vitals.score, vitals.wave, vitals.supplies, vitals.augments, vitals.run]) showNode(world, node, shown);
    }

    public show(world: World, vitals: SwarmHudVitals, config: SwarmHudConfig, text: VitalsText): void {
        const {vitals: formats, colors} = config, {values, shown} = text;
        const textWhen = (visible: boolean, format: string): string => visible ? formatHudText(format, values) : NO_TEXT;
        showLabelText(world, vitals.scoreValue, String(values.score));
        showLabelText(world, vitals.combo, textWhen(shown.combo, formats.comboFormat));
        showLabelText(world, vitals.waveText, formatHudText(formats.waveFormat, values));
        showLabelText(world, vitals.enemies, formatHudText(formats.enemiesFormat, values));
        const lifeTint = resolveTextColorRgb(text.onLastLife ? colors.danger : colors.accent, DEFAULT_TEXT_FOREGROUND_RGB);
        paintLabel(world, vitals.livesCount, text.onLastLife ? colors.danger : colors.text);
        this.showSupply(world, formats, vitals.livesCount, vitals.livesIcons, formats.lifeIcon, Number(values.lives), lifeTint);
        this.showSupply(world, formats, vitals.bombsCount, vitals.bombsIcons, formats.bombIcon, Number(values.bombs), WHITE_RGB);
        showLabelText(world, vitals.magazine, textWhen(shown.magazine, formats.magazineFormat));
        showLabelText(world, vitals.lastLife, textWhen(shown.lastLife, formats.lastLifeText));
        const run = formatHudText(shown.customRun ? formats.customRunFormat : formats.runFormat, values);
        const footer = text.showsFps ? formatHudText(formats.fpsFormat, {...values, run}) : run;
        showLabelText(world, vitals.run, footer);
        showLabelText(world, vitals.augments, text.tagLineWithin(text.columns - footer.length - FOOTER_GAP_COLUMNS));
    }

    private showSupply(world: World, formats: HudVitals, count: Entity, icons: Entity, icon: SpriteImage | undefined, amount: number, tint: number): void {
        const counted = icon === undefined || amount > formats.maxIcons;
        showLabelText(world, count, counted ? formatHudText(formats.countFormat, {count: amount}) : NO_TEXT);
        const image = world.entityManager.getComponent<UiImage>(icons, UiImage);
        if (image === undefined || icon === undefined) return;
        const strip = this._icons.stripOf(icon, counted ? ONE_ICON : amount, formats.iconGapPx);
        if (image.image !== strip) image.image = strip;
        if (image.tint !== tint) image.tint = tint;
    }
}
