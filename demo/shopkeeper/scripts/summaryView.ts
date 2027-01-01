import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {hintTextFor, InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {COLUMN_METRICS, showUiNode, UiButton, UiFocus, UiLayout, UiRect, UiText, uiTextMetricsOf, writeUiText} from "@jsengine/engine/ui";
import {ShopAction, ShopButton, ShopDaySummary, ShopHintKind, ShopHintText, ShopUi, ShopUpgradeButton} from "./components";
import {fairLabelOf, marketRowsOf, marketSummaryOf, orderLinesOf} from "./marketSummary";
import {daySummaryOf, ownedLineOf, upgradeRowsOf, upgradesTitleOf} from "./shopSummary";
import type {DaySummary, SummaryRow} from "./shopSummary";
import {fitSummaryBetweenCoveredEdges} from "./summaryFit";
import {shopTouchLayoutOf} from "./touchLayout";
import {ShopSystem} from "./shopSystem";
import {sendsToFair} from "./townFair";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";

const SHOP_UI = {shopUi: ShopUi};
const DAY_SUMMARY = {summary: ShopDaySummary};
const SUMMARIES = {read: {summary: ShopDaySummary}};
const UPGRADE_ROWS = {read: {upgradeButton: ShopUpgradeButton}, write: {label: UiText, button: UiButton}};
const NEXT_STEPS: Readonly<Partial<Record<ShopPhase, ShopAction>>> = {[ShopPhase.Morning]: ShopAction.OpenShop, [ShopPhase.DayOver]: ShopAction.NextDay};
const SHUT_PHASES: readonly ShopPhase[] = [ShopPhase.Auction, ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const BACK_LABEL = " Back to title ";
const USUAL_BUTTON_GAP = 2;
const FAIR_BUTTON_GAP = 1;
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
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary, closed = summary !== undefined || SHUT_PHASES.includes(this.world.resources.get(ShopState).phase);
        if (shopUi !== undefined) {
            showUiNode(this.world, shopUi.messageBar, !closed);
            showUiNode(this.world, shopUi.pauseButton, !closed);
            showUiNode(this.world, shopUi.statusBar, summary === undefined || !this.covers(summary.panel, shopUi.statusBar));
        }
        this._summaries.stream(SUMMARIES, ENTITIES_INCLUDING_DISABLED).consume(({entity, summary}) => {
            this.showSummary(summary);
            fitSummaryBetweenCoveredEdges(this.world, entity, summary.panel);
        });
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
        writeUiText(this.world, summary.title, shown.title);
        writeUiText(this.world, summary.text, shown.text);
        this.showButtons(summary, shown.buttonLabel, config, state);
        const button = this.entityManager.getComponent<ShopButton>(summary.button, ShopButton);
        const action = NEXT_STEPS[state.phase] ?? ShopAction.StartOver, choosing = action !== ShopAction.StartOver;
        if (button !== undefined && button.action !== action) button.action = action;
        showUiNode(this.world, summary.upgrades, choosing);
        const {touched} = shopTouchLayoutOf(this.world);
        showUiNode(this.world, summary.hint, !(choosing && touched));
        this.showHint(summary.hint, choosing ? ShopHintKind.Evening : ShopHintKind.DaySummary);
        if (!choosing) return;
        const device = touched ? InputDevice.Touch : lastInputDeviceOf(this.world);
        writeUiText(this.world, summary.upgradesTitle, morning ? hintTextFor(config.hints.market, device) : upgradesTitleOf(config, state, device));
        writeUiText(this.world, summary.owned, morning ? orderLinesOf(config, state) : ownedLineOf(config, state));
        writeUiText(this.world, summary.feedback, state.notice);
        this._rows = morning ? marketRowsOf(config, state) : upgradeRowsOf(config, state);
        this._upgradeRows.stream(UPGRADE_ROWS, ENTITIES_INCLUDING_DISABLED).consume(this.showUpgradeRow);
    }

    private showButtons({button, fairButton, backButton, buttons}: Readonly<ShopDaySummary>, label: string, config: ShopConfig, state: ShopState): void {
        const people = this.world.resources.get(ShopPeople), atFair = sendsToFair(people, state), gap = atFair ? FAIR_BUTTON_GAP : USUAL_BUTTON_GAP, layout = this.entityManager.getComponent<UiLayout>(buttons, UiLayout);
        showUiNode(this.world, fairButton, atFair);
        writeUiText(this.world, button, atFair ? label.trim() : label);
        writeUiText(this.world, backButton, atFair ? BACK_LABEL.trim() : BACK_LABEL);
        if (atFair) writeUiText(this.world, fairButton, fairLabelOf(config, people, state));
        if (layout !== undefined && layout.gap !== gap) layout.gap = gap;
    }

    private readonly showUpgradeRow = ({entity, upgradeButton, label, button}: UpgradeRowView): typeof Unchanged | undefined => {
        const row = this._rows[upgradeButton.slot];
        showUiNode(this.world, entity, row !== undefined);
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
