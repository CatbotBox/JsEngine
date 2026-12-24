import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {NO_WORD, NO_WORLD} from "../flow/inlineText";
import type {ReaderPage} from "../text/pageTexts";
import {FrameTime} from "./frameTime";
import {LivePage} from "./livePage";
import type {LiveWorld} from "./liveWorld";
import type {WorldPlace} from "./worldPlace";

export interface MarkedWord {
    readonly word: string;
    readonly world: number;
}

export const NOTHING_MARKED: MarkedWord = {word: NO_WORD, world: NO_WORLD};

const NO_WORLDS: readonly LiveWorld[] = [];

export class LiveWorlds extends Resource {
    public chosen = NOTHING_MARKED;
    public pointed = NOTHING_MARKED;
    private readonly _time: FrameTime;
    private _shown: LivePage | undefined;
    private _next: LivePage | undefined;

    public constructor(private readonly world: World) {
        super();
        this._time = new FrameTime(world);
    }

    public get worlds(): readonly LiveWorld[] {
        return this._shown?.worlds ?? NO_WORLDS;
    }

    public get page(): LivePage | undefined {
        return this._shown;
    }

    public get withKeys(): LiveWorld | undefined {
        return this._shown?.worlds.find(({hasKeys}) => hasKeys);
    }

    public get marked(): MarkedWord {
        return this.pointed === NOTHING_MARKED ? this.chosen : this.pointed;
    }

    public pageFor(page: ReaderPage): LivePage {
        if (this._shown?.page === page) return this._shown;
        if (this._next?.page !== page) this._next = new LivePage(this.world, page, this._time);
        return this._next;
    }

    public show(page: ReaderPage | undefined, places: readonly (WorldPlace | undefined)[]): void {
        const next = page === undefined ? undefined : this.pageFor(page);
        if (next !== this._shown) {
            this._shown?.end();
            this.chosen = NOTHING_MARKED;
        }
        this.pointed = NOTHING_MARKED;
        this._next = undefined;
        this._shown = next;
        next?.attach(places);
    }

    public choose(marked: MarkedWord): void {
        const isSame = this.chosen.word === marked.word && this.chosen.world === marked.world;
        this.chosen = isSame ? NOTHING_MARKED : marked;
    }
}

export function liveWorldsOf(world: World): LiveWorlds {
    return world.resources.tryGet(LiveWorlds) ?? world.resources.insert(new LiveWorlds(world));
}
