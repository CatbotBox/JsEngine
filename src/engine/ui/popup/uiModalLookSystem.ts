import {System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {Children} from "../../translation/children";
import {UiBox} from "../node/uiBox";
import {UI_HIT_TEST_MODES, UiHitTest} from "../input/uiHitTest";
import {UiLayout} from "../node/uiLayout";
import {UiModal} from "./uiModal";
import {builtInUiModalTheme, modalThemeOf} from "./uiModalTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiModalTheme} from "./uiModalTheme";
import {UI_POPUP_SORT_ORDER} from "./uiPopup";
import {UiSortOrder} from "../node/uiSortOrder";
import {resolvedBorder, resolvedColor, resolvedUnits} from "../node/uiStyleOverrides";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiModalPendingCloseSystem} from "./uiModalPendingCloseSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const DERIVED_COMPONENTS = [UiBox, UiLayout, UiSortOrder, UiHitTest];
const CENTERED = "center";

function applyBackdrop(modal: Readonly<UiModal>, style: Readonly<UiModalTheme>, box: UiBox, layout: UiLayout, sortOrder: UiSortOrder, hitTest: UiHitTest): boolean {
    let changed = false;
    const backdrop = modal.backdropFromTheme ? resolvedColor(modal.backdrop, style.backdrop) : modal.backdrop;
    if (box.background !== backdrop) {
        box.background = backdrop;
        changed = true;
    }
    if (layout.justify !== CENTERED || layout.align !== CENTERED) {
        layout.justify = CENTERED;
        layout.align = CENTERED;
        changed = true;
    }
    if (sortOrder.order < UI_POPUP_SORT_ORDER) {
        sortOrder.order = UI_POPUP_SORT_ORDER;
        changed = true;
    }
    if (hitTest.mode !== UI_HIT_TEST_MODES.always) {
        hitTest.mode = UI_HIT_TEST_MODES.always;
        changed = true;
    }
    return changed;
}

function applyDialogBox(modal: Readonly<UiModal>, style: Readonly<UiModalTheme>, box: UiBox): void {
    const background = resolvedColor(modal.background, style.background);
    const border = resolvedBorder(modal.border, style.border);
    const borderColor = resolvedColor(modal.borderColor, style.borderColor);
    const cornerRadius = resolvedUnits(modal.cornerRadius, style.cornerRadius);
    if (box.background !== background) box.background = background;
    if (box.border !== border) box.border = border;
    if (box.borderColor !== borderColor) box.borderColor = borderColor;
    if (box.cornerRadius !== cornerRadius) box.cornerRadius = cornerRadius;
}

function applyDialogLayout(modal: Readonly<UiModal>, style: Readonly<UiModalTheme>, layout: UiLayout): void {
    const paddingX = resolvedUnits(modal.paddingX, style.paddingX);
    const paddingY = resolvedUnits(modal.paddingY, style.paddingY);
    const gap = resolvedUnits(modal.gap, style.gap);
    if (layout.paddingLeft !== paddingX || layout.paddingRight !== paddingX) {
        layout.paddingLeft = paddingX;
        layout.paddingRight = paddingX;
    }
    if (layout.paddingTop !== paddingY || layout.paddingBottom !== paddingY) {
        layout.paddingTop = paddingY;
        layout.paddingBottom = paddingY;
    }
    if (layout.gap !== gap) layout.gap = gap;
}

export class UiModalLookSystem extends System {
    private readonly _modals = this.createEntityQuery([UiModal, UiBox, UiLayout, UiSortOrder, UiHitTest]);
    private readonly _themeWatch = new UiThemeWatch(builtInUiModalTheme());

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiModalPendingCloseSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._modals);
    }

    onUpdate() {
        const style = modalThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(style);
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, filterBlackList: DERIVED_COMPONENTS, structuralFilter: "additions" as const};
        this._modals.stream({read: {modal: UiModal}, optional: {children: Children}, write: {box: UiBox, layout: UiLayout, sortOrder: UiSortOrder, hitTest: UiHitTest}}, filter)
            .consume(({modal, children, box, layout, sortOrder, hitTest}) => {
                if (children !== undefined) this.applyDialogs(modal, style, children.children);
                return applyBackdrop(modal, style, box, layout, sortOrder, hitTest) ? undefined : Unchanged;
            });
    }

    private applyDialogs(modal: Readonly<UiModal>, style: Readonly<UiModalTheme>, dialogs: readonly Entity[]): void {
        const entityManager = this.entityManager;
        for (let i = 0; i < dialogs.length; i++) {
            const box = entityManager.getComponent<UiBox>(dialogs[i], UiBox);
            const layout = entityManager.getComponent<UiLayout>(dialogs[i], UiLayout);
            if (box !== undefined) applyDialogBox(modal, style, box);
            if (layout !== undefined) applyDialogLayout(modal, style, layout);
        }
    }
}
