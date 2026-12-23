import {commandBufferOf, EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiFocus} from "../input/uiFocus";
import {WITHOUT_CANCEL} from "./uiHierarchyClose";
import {isBelowTrap} from "../input/uiInputRoots";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiPointerDowns} from "../input/uiPointerDowns";
import {closeUiPopup} from "./uiPopupClose";
import {isClippedAway} from "./uiPopupPlacement";
import {UiRect} from "../node/uiRect";
import {UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTooltip} from "./uiTooltip";
import {openTooltipPopup, restyleTooltipPopup} from "./uiTooltipPopup";
import {builtInUiTooltipTheme, tooltipThemeOf} from "./uiTooltipTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiPopupDismissSystem} from "./uiPopupDismissSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";
import {MS_PER_SECOND} from "../../math/units";

type TooltipTrigger = "none" | "hover" | "focus";

const NO_TRIGGER: TooltipTrigger = "none";
const HOVER_TRIGGER: TooltipTrigger = "hover";
const FOCUS_TRIGGER: TooltipTrigger = "focus";
const NO_DELAY_MS = 0;
const NO_GRACE_MS = 0;
const NO_DEPTH = -1;
const RESTARTED = true;
const KEPT = false;

export const TOOLTIP_GRACE_MS = 500;

export class UiTooltipSystem extends System {
    private readonly _tooltips = this.createEntityQuery([UiTooltip, UiState]);
    private _tree: UiTreeIndex | undefined;
    private _lastHovered: Entity = NULL_ENTITY;
    private _lastFocused: Entity = NULL_ENTITY;
    private _target: Entity = NULL_ENTITY;
    private _trigger: TooltipTrigger = NO_TRIGGER;
    private _suppressed = false;
    private _elapsedMs = 0;
    private _graceLeftMs = NO_GRACE_MS;
    private _popup: Entity = NULL_ENTITY;
    private _popupQueued = false;
    private _shownText = "";
    private readonly _themeWatch = new UiThemeWatch(builtInUiTooltipTheme());

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiPopupDismissSystem];
    }

    protected onCreate() {
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiPointerDowns);
    }

    override onDisable(): void {
        this.hide();
        this._lastHovered = NULL_ENTITY;
        this._lastFocused = NULL_ENTITY;
        this._target = NULL_ENTITY;
        this._trigger = NO_TRIGGER;
        this._graceLeftMs = NO_GRACE_MS;
    }

    onUpdate() {
        const deltaMs = this.world.time.deltaTimeMs;
        this._graceLeftMs = this._popup === NULL_ENTITY ? Math.max(NO_GRACE_MS, this._graceLeftMs - deltaMs) : TOOLTIP_GRACE_MS;
        if (this._popup === NULL_ENTITY && this._graceLeftMs > NO_GRACE_MS) this.world.wake();
        if (this._popup === NULL_ENTITY && this._target === NULL_ENTITY && !this._tooltips.hasEntity()) return;
        const resources = this.world.resources;
        const focus = resources.getOrCreate(UiFocus);
        this._tree = resources.tryGet(UiTreeIndex);
        this.forgetLostPopup();
        let restarted = this.followHover(this.hoveredTooltipNode());
        if (resources.getOrCreate(UiPointerDowns).origins.length > 0 || this.keyPressed(resources.getOrCreate(Input))) {
            this._suppressed = true;
            this._graceLeftMs = NO_GRACE_MS;
        }
        const focused = focus.focusVisible ? this.tooltipNodeAt(focus.focused) : NULL_ENTITY;
        if (this.followFocus(focused)) restarted = true;
        if (!this.targetShowable(focus.trap)) this.retarget(NULL_ENTITY, NO_TRIGGER);
        if (this._target === NULL_ENTITY || this._suppressed) {
            this.hide();
            return;
        }
        if (!restarted) this._elapsedMs += deltaMs;
        if (this._graceLeftMs > NO_GRACE_MS || this._elapsedMs >= this.delayMsOf(this._target)) this.show();
        else this.world.wake();
        this.followStyle();
    }

    private followHover(hovered: Entity): boolean {
        if (hovered === this._lastHovered) return KEPT;
        this._lastHovered = hovered;
        if (hovered !== NULL_ENTITY) return this.retarget(hovered, HOVER_TRIGGER);
        if (this._trigger === HOVER_TRIGGER) this.retarget(NULL_ENTITY, NO_TRIGGER);
        return KEPT;
    }

    private followFocus(focused: Entity): boolean {
        if (focused === this._lastFocused) return KEPT;
        this._lastFocused = focused;
        if (focused !== NULL_ENTITY) return this.retarget(focused, FOCUS_TRIGGER);
        if (this._trigger === FOCUS_TRIGGER) this.retarget(NULL_ENTITY, NO_TRIGGER);
        return KEPT;
    }

    private retarget(entity: Entity, trigger: TooltipTrigger): boolean {
        this._trigger = entity === NULL_ENTITY ? NO_TRIGGER : trigger;
        if (entity === this._target && this._popup !== NULL_ENTITY) return KEPT;
        this.hide();
        this._target = entity;
        this._elapsedMs = 0;
        this._suppressed = false;
        return RESTARTED;
    }

    private hoveredTooltipNode(): Entity {
        const tree = this._tree;
        if (tree === undefined) return NULL_ENTITY;
        let deepest: Entity = NULL_ENTITY;
        let deepestDepth = NO_DEPTH;
        this._tooltips.stream({read: {tooltip: UiTooltip, state: UiState}}, {includeEntity: true}).consume(({entity, tooltip, state}) => {
            if (!state.hovered || tooltip.text.length === 0) return;
            const node = tree.indexOf(entity);
            if (node === NOT_IN_TREE || tree.depth[node] <= deepestDepth) return;
            deepest = entity;
            deepestDepth = tree.depth[node];
        });
        return deepest;
    }

    private tooltipNodeAt(entity: Entity): Entity {
        const entityManager = this.entityManager;
        if (entity === NULL_ENTITY || !entityManager.exists(entity)) return NULL_ENTITY;
        for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(this.world, node)) {
            const tooltip = entityManager.getComponent<UiTooltip>(node, UiTooltip);
            if (tooltip !== undefined && tooltip.text.length > 0) return node;
        }
        return NULL_ENTITY;
    }

    private keyPressed(input: Input): boolean {
        const events = input.events;
        for (let i = 0; i < events.length; i++) {
            if (events[i].type === "keyDown") return true;
        }
        return false;
    }

    private targetShowable(trap: Entity): boolean {
        const target = this._target;
        if (target === NULL_ENTITY) return true;
        const entityManager = this.entityManager;
        if (!entityManager.exists(target) || !entityManager.isEnabled(target)) return false;
        const tooltip = entityManager.getComponent<UiTooltip>(target, UiTooltip);
        if (tooltip === undefined || tooltip.text.length === 0) return false;
        const rect = entityManager.getComponent<UiRect>(target, UiRect);
        if (rect !== undefined && isClippedAway(rect)) return false;
        const tree = this._tree;
        const node = tree?.indexOf(target) ?? NOT_IN_TREE;
        return node !== NOT_IN_TREE && !isBelowTrap(tree!, node, trap);
    }

    private delayMsOf(target: Entity): number {
        const delaySeconds = this.entityManager.getComponent<UiTooltip>(target, UiTooltip)!.delaySeconds ?? tooltipThemeOf(this.world).delaySeconds;
        return Math.max(NO_DELAY_MS, delaySeconds * MS_PER_SECOND);
    }

    private show(): void {
        const text = this.entityManager.getComponent<UiTooltip>(this._target, UiTooltip)!.text;
        if (this._popup === NULL_ENTITY) {
            const theme = tooltipThemeOf(this.world);
            this._popup = openTooltipPopup(this.world, this._target, text, theme);
            this._themeWatch.record(theme);
            this._popupQueued = true;
            this._shownText = text;
            return;
        }
        if (text === this._shownText || this._popupQueued) return;
        const shown = this.entityManager.getComponent<UiText>(this._popup, UiText);
        if (shown === undefined) return;
        shown.text = text;
        this._shownText = text;
    }

    private followStyle(): void {
        if (this._popup === NULL_ENTITY || this._popupQueued) return;
        const theme = tooltipThemeOf(this.world);
        if (!this._themeWatch.differs(theme)) return;
        restyleTooltipPopup(this.world, this._popup, theme);
        this._themeWatch.record(theme);
    }

    private hide(): void {
        const popup = this._popup;
        if (popup === NULL_ENTITY) return;
        this._popup = NULL_ENTITY;
        if (this._popupQueued) commandBufferOf(this.world).destroyEntity(popup);
        else closeUiPopup(this.world, popup, WITHOUT_CANCEL);
        this._popupQueued = false;
    }

    private forgetLostPopup(): void {
        this._popupQueued = false;
        if (this._popup !== NULL_ENTITY && !this.entityManager.exists(this._popup)) this._popup = NULL_ENTITY;
    }
}

export const UI_TOOLTIP_SYSTEMS: readonly SystemCtor<System>[] = [UiTooltipSystem];
