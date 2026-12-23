import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import type {InputAction, InputEvent} from "@jsengine/engine/input";
import {NO_TAB_STOP, NOT_IN_TREE, scrollIntoView, UiEvents, UiFocus, UiFocusable, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import {UiRichTextLink} from "@jsengine/engine/ui/richText";
import {screenRectOf} from "../look/screenRect";
import {TouchScroll} from "../page/touchScroll";
import {ReaderTouchScrollSystem} from "../page/touchScrollSystem";
import {PageLink, ReaderAction, ReaderButton} from "../shell/components";
import {readerOf} from "../shell/reader";
import type {Reader, ReaderPanel} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import type {ShellArea} from "../shell/shellLayout";
import {StageAction, StageButton} from "../stage/components";
import {componentOfLink} from "../stage/componentLinks";
import {stageOf} from "../stage/stage";
import {pageTextsOf} from "../text/pageTexts";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {BACK, FORWARD} from "./readerHistory";

const NOTHING = "";

function bottomOf({y, height}: ShellArea): number {
    return y + height;
}

export class ReaderActionSystem extends ReaderSystem {
    private _actions: ProjectInputActions | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderTouchScrollSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world);
        reader.talkToTab();
        if (this.world.resources.getOrCreate(TouchScroll).isDragging) return;
        this.takeClicks(reader);
        this.takeKeys(reader);
    }

    private takeClicks(reader: Reader): void {
        const events = this.world.resources.get(UiEvents);
        for (const {target, button} of events.of("click")) if (button === PointerButton.Left) this.activate(reader, target);
        for (const {id} of events.of("choose")) this.follow(reader, id);
    }

    private follow(reader: Reader, link: string): void {
        const component = componentOfLink(link);
        if (component === undefined) reader.follow(link);
        else stageOf(this.world).chooseWord(component);
    }

    private activate(reader: Reader, target: Entity): void {
        const {entityManager} = this;
        if (!entityManager.exists(target)) return;
        const link = entityManager.getComponent<PageLink>(target, PageLink), button = entityManager.getComponent<ReaderButton>(target, ReaderButton);
        if (link !== undefined) reader.open({address: link.address, heading: link.heading});
        if (button !== undefined) this.press(reader, button.action);
        const stageButton = entityManager.getComponent<StageButton>(target, StageButton);
        if (stageButton !== undefined) stageOf(this.world).press(stageButton.action, stageButton.subject);
    }

    private press(reader: Reader, action: ReaderAction): void {
        switch (action) {
            case ReaderAction.ToggleMenu: return this.toggle(reader, "menu");
            case ReaderAction.OpenSearch: return this.toggle(reader, "search");
            case ReaderAction.ClosePanel: return this.toggle(reader, "none");
            case ReaderAction.SwitchTheme: return reader.switchTheme();
            case ReaderAction.TryAgain: return pageTextsOf(this.world).forgetFailure(reader.history.current.place.address);
        }
    }

    private toggle(reader: Reader, panel: ReaderPanel): void {
        reader.panel = reader.panel === panel ? "none" : panel;
    }

    private takeKeys(reader: Reader): void {
        const input = this.world.resources.get(Input), actions = this._actions ??= projectInputActionsOf(this.world);
        for (const event of input.events) {
            if (event.type === "gamepadButton" && event.pressed && !this.goesToExample(event, input, actions) || event.type === "keyDown" && !event.repeat) this.take(reader, input, actions, event);
        }
    }

    private goesToExample(event: InputEvent, input: Input, actions: ProjectInputActions): boolean {
        if (!stageOf(this.world).hasKeys) return false;
        if (input.isActionEvent(event, actions.back)) this.world.resources.getOrCreate(UiFocus).blur();
        return true;
    }

    private take(reader: Reader, input: Input, actions: ProjectInputActions, event: InputEvent): void {
        const is = (action: InputAction): boolean => input.isActionEvent(event, action);
        if (reader.panel !== "none" && is(actions.close)) return this.toggle(reader, "none");
        if (event.type === "keyDown" && input.keyboardClaimed) return;
        const stage = stageOf(this.world);
        if (event.type === "keyDown" && is(actions.close) && stage.letGo()) return;
        const isModified = event.type === "keyDown" && (event.ctrl || event.alt || event.meta);
        if (is(actions.quit) && reader.canQuit) return this.world.requestQuit();
        if (is(actions.search)) return this.toggle(reader, "search");
        if (is(actions.back)) return reader.back();
        if (is(actions.forward)) return reader.forward();
        if (isModified) return;
        if (is(actions.menu)) return this.toggle(reader, "menu");
        if (is(actions.theme)) return reader.switchTheme();
        if (is(actions.nextPage)) return reader.openNeighbour(FORWARD);
        if (is(actions.previousPage)) return reader.openNeighbour(BACK);
        if (is(actions.pauseExample)) return stage.press(StageAction.PauseOrPlay, NOTHING);
        if (is(actions.stepExample)) return stage.press(StageAction.Step, NOTHING);
        if (is(actions.slowExample)) return stage.press(StageAction.Slow, NOTHING);
        if (is(actions.restartExample)) return stage.press(StageAction.StartAgain, NOTHING);
        if (is(actions.focusNext)) return this.moveFocus(reader, FORWARD);
        if (is(actions.focusPrevious)) return this.moveFocus(reader, BACK);
        if (is(actions.openFocused)) this.openFocused(reader);
    }

    private openFocused(reader: Reader): void {
        const {focused} = this.world.resources.getOrCreate(UiFocus);
        if (focused === NULL_ENTITY || !this.entityManager.exists(focused)) return;
        const link = this.entityManager.getComponent<UiRichTextLink>(focused, UiRichTextLink);
        if (link === undefined) this.activate(reader, focused);
        else this.follow(reader, link.link);
    }

    private moveFocus(reader: Reader, steps: number): void {
        const view = reader.panel === "menu" ? this.shell.menu : reader.panel === "search" ? this.shell.search : reader.shown?.scroller;
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (view === undefined) return;
        const stops = reader.panel === "none" ? [...this.stopsIn(view), ...this.stopsIn(this.shell.stage)] : this.stopsIn(view);
        const isFocusInside = stops.includes(focus.focused);
        const next = isFocusInside ? stops[stops.indexOf(focus.focused) + steps] : this.nearestStop(stops, view, steps);
        if (next === undefined) return;
        focus.focus(next);
        if (!this.isInView(next, view)) scrollIntoView(this.world, next);
    }

    private stopsIn(view: Entity): readonly Entity[] {
        const tree = this.world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(view) ?? NOT_IN_TREE;
        return tree === undefined || node === NOT_IN_TREE ? [] : tree.entities.slice(node, tree.subtreeEnd[node]).filter(entity => this.takesFocus(entity));
    }

    private takesFocus(entity: Entity): boolean {
        const focusable = this.entityManager.getComponent<UiFocusable>(entity, UiFocusable);
        return focusable !== undefined && focusable.tabIndex !== NO_TAB_STOP && this.entityManager.hasComponent(entity, UiInteractable);
    }

    private nearestStop(stops: readonly Entity[], view: Entity, steps: number): Entity | undefined {
        const top = screenRectOf(this.world, view).y, bottom = bottomOf(screenRectOf(this.world, view));
        return steps > 0
            ? stops.find(stop => screenRectOf(this.world, stop).y >= top)
            : [...stops].reverse().find(stop => bottomOf(screenRectOf(this.world, stop)) <= bottom);
    }

    private isInView(entity: Entity, view: Entity): boolean {
        const rect = screenRectOf(this.world, entity), viewRect = screenRectOf(this.world, view);
        return rect.y >= viewRect.y && bottomOf(rect) <= bottomOf(viewRect);
    }
}
