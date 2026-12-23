import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, Key, PointerButton} from "@jsengine/engine/input";
import type {InputAction, InputEvent, KeyDownEvent} from "@jsengine/engine/input";
import {NO_TAB_STOP, NOT_IN_TREE, scrollIntoView, UiEvents, UiFocus, UiFocusable, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import {InlineText, NO_LINK} from "../flow/inlineText";
import {liveWorldsOf, NOTHING_MARKED} from "../live/liveWorlds";
import {scrollToWorld} from "../live/showWorld";
import {screenRectOf} from "../look/screenRect";
import {headingReadIn, scrollOf, scrollTo} from "../page/pagePosition";
import {TouchScroll} from "../page/touchScroll";
import {ReaderTouchScrollSystem} from "../page/touchScrollSystem";
import {PageLink, ReaderAction, ReaderButton} from "../shell/components";
import {readerOf} from "../shell/reader";
import type {Reader, ReaderPanel} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import type {ShellArea} from "../shell/shellLayout";
import {pageTextsOf} from "../text/pageTexts";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {BACK, FORWARD, NO_HEADING} from "./readerHistory";

const NO_POSITION = 0;

function isTab(event: InputEvent): event is KeyDownEvent {
    return event.type === "keyDown" && event.key === Key.Tab && !event.ctrl && !event.alt && !event.meta;
}

function bottomOf({y, height}: ShellArea): number {
    return y + height;
}

export class ReaderActionSystem extends ReaderSystem {
    private _actions: ProjectInputActions | undefined;
    private _hadFocus = false;
    private _rowsBefore: number | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderTouchScrollSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world);
        reader.talkToTab();
        if (!this.world.resources.getOrCreate(TouchScroll).isDragging) {
            this.takeClicks(reader);
            this.takeKeys(reader);
        }
        this._hadFocus = this.world.resources.getOrCreate(UiFocus).focused !== NULL_ENTITY;
        this._rowsBefore = reader.shown && scrollOf(this.world, reader.shown.scroller)?.scrollY;
    }

    private takeClicks(reader: Reader): void {
        const events = this.world.resources.get(UiEvents);
        for (const {target, button} of events.of("click")) if (button === PointerButton.Left) this.activate(reader, target);
    }

    private followInline(reader: Reader, {link, word, world}: Readonly<InlineText>): void {
        if (link !== NO_LINK) return reader.follow(link);
        const live = liveWorldsOf(this.world);
        live.choose({word, world});
        if (live.chosen !== NOTHING_MARKED) scrollToWorld(this.world, reader, world);
    }

    private activate(reader: Reader, target: Entity): void {
        const {entityManager} = this;
        if (!entityManager.exists(target)) return;
        const link = entityManager.getComponent<PageLink>(target, PageLink), button = entityManager.getComponent<ReaderButton>(target, ReaderButton);
        if (link !== undefined) reader.open({address: link.address, heading: link.heading});
        if (button !== undefined) this.press(reader, button.action);
        const inline = entityManager.getComponent<InlineText>(target, InlineText);
        if (inline !== undefined) this.followInline(reader, inline);
    }

    private press(reader: Reader, action: ReaderAction): void {
        switch (action) {
            case ReaderAction.ToggleMenu: return this.toggle(reader, "menu");
            case ReaderAction.OpenSearch: return this.toggle(reader, "search");
            case ReaderAction.ClosePanel: return this.toggle(reader, "none");
            case ReaderAction.SwitchTheme: return reader.switchTheme();
            case ReaderAction.OpenPlainPage: return reader.openPlainPage(reader.shown === undefined ? NO_HEADING : headingReadIn(this.world, reader.shown));
            case ReaderAction.TryAgain: return pageTextsOf(this.world).forgetFailure(reader.history.current.place.address);
        }
    }

    private toggle(reader: Reader, panel: ReaderPanel): void {
        reader.panel = reader.panel === panel ? "none" : panel;
    }

    private takeKeys(reader: Reader): void {
        const input = this.world.resources.get(Input), actions = this._actions ??= projectInputActionsOf(this.world);
        const firstTab = this._hadFocus ? undefined : input.events.find(isTab);
        if (firstTab !== undefined) this.enter(reader, firstTab.shift ? BACK : FORWARD);
        for (const event of input.events) {
            if (event.type === "gamepadButton" && event.pressed && !this.goesToExample(event, input, actions) || event.type === "keyDown" && !event.repeat) this.take(reader, input, actions, event);
        }
    }

    private goesToExample(event: InputEvent, input: Input, actions: ProjectInputActions): boolean {
        if (liveWorldsOf(this.world).withKeys === undefined) return false;
        if (input.isActionEvent(event, actions.back)) this.world.resources.getOrCreate(UiFocus).blur();
        return true;
    }

    private take(reader: Reader, input: Input, actions: ProjectInputActions, event: InputEvent): void {
        const is = (action: InputAction): boolean => input.isActionEvent(event, action);
        if (reader.panel !== "none" && is(actions.close)) return this.toggle(reader, "none");
        if (event.type === "keyDown" && input.keyboardClaimed) return;
        if (event.type === "keyDown" && is(actions.close)) liveWorldsOf(this.world).chosen = NOTHING_MARKED;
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
        if (is(actions.focusNext)) return this.moveFocus(reader, FORWARD);
        if (is(actions.focusPrevious)) return this.moveFocus(reader, BACK);
        if (is(actions.openFocused)) this.openFocused(reader);
    }

    private openFocused(reader: Reader): void {
        const {focused} = this.world.resources.getOrCreate(UiFocus);
        if (focused === NULL_ENTITY || !this.entityManager.exists(focused)) return;
        this.activate(reader, focused);
        this.world.resources.get(UiEvents).emit("click", focused, focused, NO_POSITION, NO_POSITION);
    }

    private moveFocus(reader: Reader, steps: number): void {
        const view = this.viewOf(reader), {focused} = this.world.resources.getOrCreate(UiFocus);
        if (view === undefined) return;
        const stops = this.stopsIn(view);
        if (!stops.includes(focused)) return this.focusNearest(reader, steps);
        this.focusOn(stops[stops.indexOf(focused) + steps], view);
    }

    private focusNearest(reader: Reader, steps: number): void {
        const view = this.viewOf(reader);
        if (view !== undefined) this.focusOn(this.nearestStop(this.stopsIn(view), view, steps), view);
    }

    private enter(reader: Reader, steps: number): void {
        if (reader.shown !== undefined && this._rowsBefore !== undefined) scrollTo(this.world, reader.shown.scroller, this._rowsBefore);
        this.focusNearest(reader, steps);
    }

    private viewOf({panel, shown}: Reader): Entity | undefined {
        return panel === "menu" ? this.shell.menu : panel === "search" ? this.shell.search : shown?.scroller;
    }

    private focusOn(stop: Entity | undefined, view: Entity): void {
        if (stop === undefined) return;
        this.world.resources.getOrCreate(UiFocus).focus(stop);
        if (!this.isInView(stop, view)) scrollIntoView(this.world, stop);
    }

    private stopsIn(view: Entity): readonly Entity[] {
        const tree = this.world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(view) ?? NOT_IN_TREE;
        return tree === undefined || node === NOT_IN_TREE ? [] : tree.entities.slice(node, tree.subtreeEnd[node]).filter(entity => this.takesFocus(entity));
    }

    private takesFocus(entity: Entity): boolean {
        const focusable = this.entityManager.getComponent<UiFocusable>(entity, UiFocusable);
        return focusable !== undefined && focusable.tabIndex !== NO_TAB_STOP && this.entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === false;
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
