import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {COLUMN_METRICS, UiButton, UiFocus, UiRect, UiText, uiTextMetricsOf} from "@jsengine/engine/ui";
import {ShopAction, ShopButton, ShopDaySummary, ShopHintKind, ShopHintText, ShopUi, ShopUpgradeButton} from "./components";
import {hintTextFor} from "./controlHints";
import {marketRowsOf, marketSummaryOf, orderLinesOf} from "./marketSummary";
import {daySummaryOf, ownedLineOf, upgradeRowsOf, upgradesTitleOf} from "./shopSummary";
import type {DaySummary, SummaryRow} from "./shopSummary";
import {shopTouchLayoutOf} from "./touchLayout";
import {ShopSystem} from "./shopSystem";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const DAY_SUMMARY = {summary: ShopDaySummary};
const SUMMARIES = {read: {summary: ShopDaySummary}};
const UPGRADE_ROWS = {read: {upgradeButton: ShopUpgradeButton}, write: {label: UiText, button: UiButton}};
const NEXT_STEPS: Readonly<Partial<Record<ShopPhase, ShopAction>>> = {[ShopPhase.Morning]: ShopAction.OpenShop, [ShopPhase.DayOver]: ShopAction.NextDay};
const NOT_LAID_OUT = 0;
const NO_ROWS: readonly SummaryRow[] = [];

interface UpgradeRowView {
    readonly entity: Entity;
    readonly upgradeButton: Readonly<ShopUpgradeButton>;
    readonly label: UiText;
    readonly button: UiButton;
}

export class ShopSummaryViewSystem extends ShopSystem {
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _upgradeRows = this.createEntityQuery([ShopUpgradeButton, UiText, UiButton]);
    private _rows: readonly SummaryRow[] = NO_ROWS;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary, closed = summary !== undefined;
        if (shopUi !== undefined) {
            setUiShown(this.world, shopUi.messageBar, !closed);
            setUiShown(this.world, shopUi.pauseButton, !closed);
            setUiShown(this.world, shopUi.statusBar, summary === undefined || !this.covers(summary.panel, shopUi.statusBar));
        }
        this._summaries.stream(SUMMARIES, INCLUDING_DISABLED).consume(({summary}) => this.showSummary(summary));
    }

    private covers(panel: Entity, bar: Entity): boolean {
        const panelRect = this.entityManager.getComponent<UiRect>(panel, UiRect), barRect = this.entityManager.getComponent<UiRect>(bar, UiRect);
        if (panelRect === undefined || barRect === undefined || panelRect.height === NOT_LAID_OUT) return false;
        const drawnInWholeRows = uiTextMetricsOf(this.world) === COLUMN_METRICS;
        return (drawnInWholeRows ? Math.round(panelRect.y) : panelRect.y) < barRect.y + barRect.height;
    }

    private summaryToShow(morning: boolean): DaySummary {
        return morning ? marketSummaryOf(this.world) : daySummaryOf(this.world);
    }

    private showSummary(summary: Readonly<ShopDaySummary>): void {
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState), morning = state.phase === ShopPhase.Morning, shown = this.summaryToShow(morning);
        showUiText(this.world, summary.title, shown.title);
        showUiText(this.world, summary.text, shown.text);
        showUiText(this.world, summary.button, shown.buttonLabel);
        const button = this.entityManager.getComponent<ShopButton>(summary.button, ShopButton);
        const action = NEXT_STEPS[state.phase] ?? ShopAction.StartOver, choosing = action !== ShopAction.StartOver;
        if (button !== undefined && button.action !== action) button.action = action;
        setUiShown(this.world, summary.upgrades, choosing);
        const {touched} = shopTouchLayoutOf(this.world);
        setUiShown(this.world, summary.hint, !(choosing && touched));
        this.showHint(summary.hint, choosing ? ShopHintKind.Evening : ShopHintKind.DaySummary);
        if (!choosing) return;
        const device = touched ? InputDevice.Touch : lastInputDeviceOf(this.world);
        showUiText(this.world, summary.upgradesTitle, morning ? hintTextFor(config.hints.market, device) : upgradesTitleOf(config, state, device));
        showUiText(this.world, summary.owned, morning ? orderLinesOf(config, state) : ownedLineOf(config, state));
        showUiText(this.world, summary.feedback, state.notice);
        this._rows = morning ? marketRowsOf(config, state) : upgradeRowsOf(config, state);
        this._upgradeRows.stream(UPGRADE_ROWS, ENTITIES_INCLUDING_DISABLED).consume(this.showUpgradeRow);
    }

    private readonly showUpgradeRow = ({entity, upgradeButton, label, button}: UpgradeRowView): typeof Unchanged | undefined => {
        const row = this._rows[upgradeButton.slot];
        setUiShown(this.world, entity, row !== undefined);
        if (row === undefined) return Unchanged;
        const foreground = row.available ? row.foreground ?? TextColor.DEFAULT : this.showsFocusOn(entity) ? upgradeButton.focusedUnaffordableForeground : upgradeButton.unaffordableForeground;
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
}
