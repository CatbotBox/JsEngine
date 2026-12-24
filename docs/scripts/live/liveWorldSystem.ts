import type {System, SystemCtor} from "@jsengine/engine/core";
import {HostedProjects} from "@jsengine/engine/hostedWorlds";
import {POINTER_FOCUS, UiFocus} from "@jsengine/engine/ui";
import type {UiRect} from "@jsengine/engine/ui";
import {readerLookOf} from "../look/readerLook";
import {readerMetricsOf} from "../look/readerMetrics";
import type {BuiltPage} from "../page/pageBuilder";
import {rectOf, scrollOf} from "../page/pagePosition";
import {readerOf} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {ReaderShellSystem} from "../shell/shellSystem";
import {DividerDrag} from "./dividerDrag";
import type {LiveWorld} from "./liveWorld";
import {liveWorldsOf} from "./liveWorlds";
import type {LiveWorlds} from "./liveWorlds";
import {WorldButtons} from "./worldButtons";
import {WorldPointing} from "./worldPointing";
import {screensAwayOf, shownPartOf} from "./worldSight";

const MOST_STARTING_AT_ONCE = 2;
const SIDES = 2;

interface MutableSight {
    screensAway: number;
    isSeen: boolean;
    mayStart: boolean;
    movesLess: boolean;
}

export class ReaderLiveWorldSystem extends ReaderSystem {
    private readonly _sight: MutableSight = {screensAway: Infinity, isSeen: false, mayStart: false, movesLess: false};
    private _pointing!: WorldPointing;
    private _buttons!: WorldButtons;
    private _dividers!: DividerDrag;
    private _built: BuiltPage | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderShellSystem];
    }

    protected override onCreate(): void {
        super.onCreate();
        this._pointing = new WorldPointing(this.world);
        this._buttons = new WorldButtons(this.world);
        this._dividers = new DividerDrag(this.world);
    }

    onUpdate(): void {
        const {shown, panel} = readerOf(this.world), live = liveWorldsOf(this.world);
        if (shown === undefined) return;
        if (shown.built !== this._built) {
            this._built = shown.built;
            live.show(shown.page, shown.built.worlds);
            this.keepKeys(live);
            return;
        }
        const {worlds} = live, view = rectOf(this.world, shown.scroller);
        if (worlds.length === 0 || view === undefined) return;
        this._buttons.update(worlds);
        this._dividers.update(worlds);
        this._pointing.update(worlds);
        this._sight.movesLess = readerLookOf(this.world).movesLess;
        this.updateWorlds(worlds, view, panel === "none");
    }

    private keepKeys({withKeys}: LiveWorlds): void {
        if (withKeys?.place !== undefined) this.world.resources.getOrCreate(UiFocus).focus(withKeys.place.surface, POINTER_FOCUS);
    }

    private updateWorlds(worlds: readonly LiveWorld[], view: Readonly<UiRect>, isUncovered: boolean): void {
        let free = this.world.resources.tryGet(HostedProjects) === undefined ? 0 : MOST_STARTING_AT_ONCE;
        for (const live of worlds) if (live.isStarting) free--;
        for (const live of worlds) if (this.isInView(live, view)) free -= this.updateWorld(live, view, isUncovered, free);
        for (const live of worlds) if (!this.isInView(live, view)) free -= this.updateWorld(live, view, false, free);
    }

    private updateWorld(live: LiveWorld, view: Readonly<UiRect>, isSeen: boolean, free: number): number {
        const rect = live.place === undefined ? undefined : rectOf(this.world, live.place.surface), wasStarting = live.isStarting, sight = this._sight;
        sight.screensAway = rect === undefined ? Infinity : screensAwayOf(view, rect);
        sight.isSeen = isSeen;
        sight.mayStart = free > 0;
        if (live.belongsToPage && live.place !== undefined) sight.screensAway = 0;
        const hadDirections = live.takesDirections;
        live.update(sight);
        if (!hadDirections && live.takesDirections) this.keepTextInPlace(live, view);
        return !wasStarting && live.isStarting ? 1 : 0;
    }

    private keepTextInPlace({place}: LiveWorld, view: Readonly<UiRect>): void {
        const {shown} = readerOf(this.world), rect = place === undefined ? undefined : rectOf(this.world, place.surface), {touchButtonRows, touchPaddingRows} = readerMetricsOf(this.world);
        if (shown === undefined || rect === undefined || rect.y + rect.height > view.y) return;
        const scroll = scrollOf(this.world, shown.scroller)!;
        scroll.scrollY += touchButtonRows + SIDES * touchPaddingRows;
    }

    private isInView({place, form}: LiveWorld, view: Readonly<UiRect>): boolean {
        const rect = place === undefined ? undefined : rectOf(this.world, place.surface);
        return form !== "box" || rect !== undefined && shownPartOf(view, rect) > 0;
    }
}
