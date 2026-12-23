import {commandBufferOf, EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import type {SystemCtor} from "../../core/system";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {Children} from "../../translation/children";
import {TranslationSystemGroup} from "../../translation/translationSystemGroup";
import {UiEvents} from "../input/uiEvents";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiToast, UiToasts} from "./uiToast";
import type {LiveUiToast, PendingUiToast} from "./uiToast";
import {toastComponents, toastLines, toastStackComponents} from "./uiToastParts";
import {UiText} from "../node/uiText";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {toastThemeOf} from "./uiToastTheme";
import type {UiToastTheme} from "./uiToastTheme";

const STACK_NAME = "toasts";
const TOAST_NAME = "toast";
const RESTARTED_MS = 0;
const OLDEST = 0;
const NO_TOASTS = 0;

export class UiToastSystem extends System {
    private readonly _spawned = new Set<Entity>();
    private readonly _metricsWatch = new UiTextMetricsWatch();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(UiToasts);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
    }

    onUpdate(): void {
        const toasts = this.world.resources.getOrCreate(UiToasts);
        const theme = toastThemeOf(this.world);
        const maxVisible = Math.max(NO_TOASTS, Math.floor(theme.maxVisible));
        this.age(toasts, this.world.time.deltaTimeMs);
        this.keepOrder(toasts);
        if (this._metricsWatch.changed(uiTextMetricsOf(this.world))) this.rewrap(toasts, theme);
        this._spawned.clear();
        const pending = toasts.pending.splice(0);
        for (const shown of pending.slice(Math.max(NO_TOASTS, pending.length - maxVisible))) this.show(toasts, shown, theme);
        while (toasts.live.length > maxVisible) this.dismiss(toasts, toasts.live[OLDEST]);
        if (toasts.live.length > NO_TOASTS) this.world.wake();
    }

    private toastOf(entity: Entity): UiToast | undefined {
        return this.entityManager.exists(entity) ? this.entityManager.getComponent<UiToast>(entity, UiToast) : undefined;
    }

    private age(toasts: UiToasts, deltaMs: number): void {
        const events = this.world.resources.tryGet(UiEvents);
        for (const live of [...toasts.live]) {
            const toast = this.toastOf(live.entity);
            if (toast === undefined) {
                if (!this._spawned.has(live.entity)) toasts.live.splice(toasts.live.indexOf(live), 1);
                continue;
            }
            toast.elapsedMs += deltaMs;
            if (toast.elapsedMs >= toast.durationMs || events?.clicked(live.entity) === true) this.dismiss(toasts, live);
        }
    }

    private rewrap(toasts: UiToasts, theme: Readonly<UiToastTheme>): void {
        const metrics = uiTextMetricsOf(this.world);
        for (const live of toasts.live) {
            const label = this.entityManager.exists(live.entity) ? this.entityManager.getComponent<UiText>(live.entity, UiText) : undefined;
            if (label === undefined) continue;
            const lines = toastLines(live.text, theme, metrics);
            if (label.text !== lines) label.text = lines;
        }
    }

    private keepOrder(toasts: UiToasts): void {
        const children = this.entityManager.exists(toasts.stack) ? this.entityManager.getComponent<Children>(toasts.stack, Children) : undefined;
        if (children === undefined) return;
        let index = 0;
        for (const live of toasts.live) {
            if (!children.has(live.entity)) continue;
            if (children.indexOf(live.entity) !== index) children.moveChild(live.entity, index);
            index++;
        }
    }

    private show(toasts: UiToasts, pending: PendingUiToast, theme: Readonly<UiToastTheme>): void {
        const newest = toasts.live[toasts.live.length - 1];
        if (newest !== undefined && newest.text === pending.text) {
            const toast = this.toastOf(newest.entity);
            if (toast !== undefined) toast.elapsedMs = RESTARTED_MS;
            return;
        }
        const buffer = commandBufferOf(this.world);
        if (toasts.stack === NULL_ENTITY || (!this.entityManager.exists(toasts.stack) && !this._spawned.has(toasts.stack))) {
            toasts.stack = buffer.createEntity(STACK_NAME, toastStackComponents(theme));
            this._spawned.add(toasts.stack);
        }
        const entity = buffer.createEntity(TOAST_NAME, toastComponents(pending.text, pending.look, theme, toasts.stack, uiTextMetricsOf(this.world)));
        this._spawned.add(entity);
        toasts.live.push({entity, text: pending.text});
    }

    private dismiss(toasts: UiToasts, live: LiveUiToast): void {
        toasts.live.splice(toasts.live.indexOf(live), 1);
        commandBufferOf(this.world).destroyEntity(live.entity);
    }
}

export const UI_TOAST_SYSTEMS: readonly SystemCtor<System>[] = [UiToastSystem];
