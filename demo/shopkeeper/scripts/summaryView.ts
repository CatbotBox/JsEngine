import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiFocus, UiText} from "@jsengine/engine/ui";
import {ShopAction, ShopButton, ShopDaySummary, ShopHintKind, ShopHintText, ShopUpgradeButton} from "./components";
import {daySummaryOf, ownedLineOf, upgradeRowsOf, upgradesTitleOf} from "./shopSummary";
import type {UpgradeRow} from "./shopSummary";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopState} from "../generated/config";

const SUMMARIES = {read: {summary: ShopDaySummary}};
const UPGRADE_ROWS = {read: {upgradeButton: ShopUpgradeButton}, write: {label: UiText, button: UiButton}};
const NO_ROWS: readonly UpgradeRow[] = [];

interface UpgradeRowView {
    readonly entity: Entity;
    readonly upgradeButton: Readonly<ShopUpgradeButton>;
    readonly label: UiText;
    readonly button: UiButton;
}

export class ShopSummaryViewSystem extends ShopSystem {
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _upgradeRows = this.createEntityQuery([ShopUpgradeButton, UiText, UiButton]);
    private _rows: readonly UpgradeRow[] = NO_ROWS;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireAnyForUpdate(this._summaries);
    }

    onUpdate(): void {
        this._summaries.stream(SUMMARIES, INCLUDING_DISABLED).consume(({summary}) => this.showSummary(summary));
    }

    private showSummary(summary: Readonly<ShopDaySummary>): void {
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState), shown = daySummaryOf(this.world);
        this.showText(summary.title, shown.title);
        this.showText(summary.text, shown.text);
        this.showText(summary.button, shown.buttonLabel);
        const button = this.entityManager.getComponent<ShopButton>(summary.button, ShopButton);
        const action = shown.startsOver ? ShopAction.StartOver : ShopAction.NextDay;
        if (button !== undefined && button.action !== action) button.action = action;
        const evening = !shown.startsOver;
        this.setShown(summary.upgrades, evening);
        this.showHint(summary.hint, evening ? ShopHintKind.Evening : ShopHintKind.DaySummary);
        if (!evening) return;
        this.showText(summary.upgradesTitle, upgradesTitleOf(config, state));
        this.showText(summary.owned, ownedLineOf(config, state));
        this.showText(summary.feedback, state.upgradeNotice);
        this._rows = upgradeRowsOf(config, state);
        this._upgradeRows.stream(UPGRADE_ROWS, ENTITIES_INCLUDING_DISABLED).consume(this.showUpgradeRow);
    }

    private readonly showUpgradeRow = ({entity, upgradeButton, label, button}: UpgradeRowView): typeof Unchanged | undefined => {
        const row = this._rows[upgradeButton.slot];
        this.setShown(entity, row !== undefined);
        if (row === undefined) return Unchanged;
        const foreground = row.affordable ? TextColor.DEFAULT : this.showsFocusOn(entity) ? upgradeButton.focusedUnaffordableForeground : upgradeButton.unaffordableForeground;
        if (label.text === row.text && button.foreground === foreground) return Unchanged;
        label.text = row.text;
        button.foreground = foreground;
        return undefined;
    };

    private showsFocusOn(entity: Entity): boolean {
        const focus = this.world.resources.getOrCreate(UiFocus);
        return focus.focusVisible && focus.focused === entity;
    }

    private showHint(entity: Entity, kind: ShopHintKind): void {
        const hint = this.entityManager.getComponent<ShopHintText>(entity, ShopHintText);
        if (hint !== undefined && hint.hint !== kind) hint.hint = kind;
    }

    private setShown(entity: Entity, shown: boolean): void {
        if (this.entityManager.exists(entity) && this.entityManager.isEnabled(entity) !== shown) commandBufferOf(this.world).setEnabledState(entity, shown);
    }

    private showText(entity: Entity, text: string): void {
        const label = this.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }
}
