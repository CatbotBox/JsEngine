import {Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {otherTheme, readerLookOf} from "../look/readerLook";
import {BACK, FORWARD, NO_HEADING, ReaderHistory} from "../navigation/readerHistory";
import type {HistoryEntry, ReaderPlace, TextPosition} from "../navigation/readerHistory";
import {tabChannelOf} from "../navigation/tabChannel";
import type {TabChannel} from "../navigation/tabChannel";
import type {BuiltPage} from "../page/pageBuilder";
import {readTarget} from "../text/linkTarget";
import {pageTextsOf} from "../text/pageTexts";
import type {PageTexts, ReaderPage} from "../text/pageTexts";
import type {ShellLayout, TextArea} from "./shellLayout";

export type ReaderPanel = "none" | "menu" | "search";

export interface ShownPage {
    readonly page: ReaderPage | undefined;
    readonly entry: HistoryEntry;
    readonly layout: ShellLayout;
    readonly widest: TextArea;
    readonly scroller: Entity;
    readonly article: Entity;
    readonly controls: Entity;
    readonly ring: Entity;
    readonly built: BuiltPage;
}

const PAGE_PARAMETER = "page";
const HEADING_PARAMETER = "heading";
const NO_NOTICE = "";
const PLAIN_PAGES_FOLDER = "../";
const PLAIN_PAGE_SUFFIX = ".html";
const HEADING_MARK = "#";

export class Reader extends Resource {
    public panel: ReaderPanel = "none";
    public shown: ShownPage | undefined;
    public notice = NO_NOTICE;
    public wantedRows: number | undefined;
    public readPosition: (() => TextPosition | undefined) | undefined;
    private _toldEntry: HistoryEntry | undefined;
    private _tabFollows = false;

    public constructor(private readonly world: World, private readonly texts: PageTexts, public readonly history: ReaderHistory, private readonly tab: TabChannel | undefined) {
        super();
    }

    public open(place: ReaderPlace): void {
        if (!this.texts.isKnown(place.address)) return;
        this.leaveEntry();
        const {place: current} = this.history.current;
        if (current.address === place.address && current.heading === place.heading) {
            this.history.renew();
            this._tabFollows = true;
        } else {
            this.history.visit(place);
        }
    }

    public openNeighbour(steps: number): void {
        const neighbour = this.texts.neighbourOf(this.history.current.place.address, steps);
        if (neighbour !== undefined) this.open({address: neighbour.address, heading: NO_HEADING});
    }

    public follow(writtenLink: string): void {
        const target = readTarget(writtenLink);
        if (target.kind === "page") this.open(target.place);
        else if (target.kind === "outside") this.leaveTo(target.url);
    }

    public get hasPlainPages(): boolean {
        return this.tab !== undefined;
    }

    public openPlainPage(heading: string): void {
        const {address} = this.history.current.place;
        this.leaveTo(PLAIN_PAGES_FOLDER + address + PLAIN_PAGE_SUFFIX + (heading === NO_HEADING ? "" : HEADING_MARK + heading));
    }

    public leaveTo(url: string): void {
        if (this.tab?.answered === true) this.tab.send({kind: "leave", url});
        else this.notice = url;
    }

    public back(): void {
        this.step(BACK, this.history.canGoBack);
    }

    public forward(): void {
        this.step(FORWARD, this.history.canGoForward);
    }

    public switchTheme(): void {
        const look = readerLookOf(this.world);
        look.theme = otherTheme(look.theme);
        this.tab?.send({kind: "theme", theme: look.theme});
    }

    public toggleMenu(): void {
        if (this.shown?.layout.kind !== "wide") {
            this.panel = this.panel === "menu" ? "none" : "menu";
            return;
        }
        const look = readerLookOf(this.world);
        look.sideMenu = look.sideMenu === "shown" ? "hidden" : "shown";
        this.tab?.send({kind: "menu", menu: look.sideMenu});
    }

    public get canQuit(): boolean {
        return this.tab === undefined;
    }

    public talkToTab(): void {
        const {tab, history} = this;
        if (tab === undefined) return;
        for (const message of tab.takeReceived()) {
            this._tabFollows = true;
            if (message.kind === "hello") {
                history.startAt(message.index);
            } else if (this.texts.isKnown(message.place.address)) {
                this.leaveEntry();
                history.goTo(message.index, message.place);
            }
        }
        const {current, index} = history;
        if (!tab.answered || current === this._toldEntry) return;
        tab.send({kind: "opened", index, place: current.place, title: this.texts.titleOf(current.place.address), replaces: this._tabFollows});
        this._toldEntry = current;
        this._tabFollows = false;
    }

    private step(steps: number, isPossible: boolean): void {
        if (!isPossible) return;
        if (this.tab?.answered === true) {
            this.tab.send({kind: "step", steps});
            return;
        }
        this.leaveEntry();
        this.history.step(steps);
    }

    private leaveEntry(): void {
        this.notice = NO_NOTICE;
        this.panel = "none";
        if (this.shown?.entry === this.history.current) this.history.current.position = this.readPosition?.();
    }
}

export function readerOf(world: World): Reader {
    const known = world.resources.tryGet(Reader);
    if (known !== undefined) return known;
    const texts = pageTextsOf(world), launch = world.resources.tryGet(LaunchParameters);
    const asked = launch?.get(PAGE_PARAMETER) ?? "";
    const start = texts.isKnown(asked)
        ? {address: asked, heading: launch?.get(HEADING_PARAMETER) ?? NO_HEADING}
        : {address: texts.pages[0]?.address ?? "", heading: NO_HEADING};
    return world.resources.insert(new Reader(world, texts, new ReaderHistory(start), tabChannelOf(world)));
}
