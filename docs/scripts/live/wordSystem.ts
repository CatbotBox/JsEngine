import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {UiEvents, UiInteractable, UiState} from "@jsengine/engine/ui";
import {InlineText, NO_LINK, NO_WORD} from "../flow/inlineText";
import type {InlineLook} from "../flow/inlineText";
import {paintInlineText} from "../flow/inlineTextPainter";
import {paletteOf} from "../look/readerLook";
import {TouchScroll} from "../page/touchScroll";
import {ReaderSystem} from "../shell/readerSystem";
import {ReaderLiveValueSystem} from "./liveValueSystem";
import {liveWorldsOf, NOTHING_MARKED} from "./liveWorlds";
import type {LiveWorlds, MarkedWord} from "./liveWorlds";
import {WorldFrames} from "./worldFrames";

const FRAMES_BETWEEN_LOOKS_FOR_WORDS = 10;
const INLINE_TEXTS = {read: {inline: InlineText, state: UiState, interactable: UiInteractable}};
const WITH_ENTITY = {includeEntity: true as const};

interface Repaint {
    readonly entity: Entity;
    readonly look: InlineLook;
}

function lookOf({link, word, world}: Readonly<InlineText>, {hovered, focusVisible, pressed}: Readonly<UiState>, isKnown: boolean, marked: MarkedWord): InlineLook {
    if (link !== NO_LINK) return hovered || focusVisible || pressed ? "pointed" : "idle";
    if (!isKnown) return "plain";
    return word === marked.word && world === marked.world ? "pointed" : "idle";
}

export class ReaderWordSystem extends ReaderSystem {
    private readonly _inlineTexts = this.createEntityQuery([InlineText, UiState, UiInteractable]);
    private readonly _repaints: Repaint[] = [];
    private readonly _learned: Entity[] = [];
    private _frames!: WorldFrames;
    private _pointed: MarkedWord = NOTHING_MARKED;
    private _framesToLook = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderLiveValueSystem];
    }

    protected override onCreate(): void {
        super.onCreate();
        this._frames = new WorldFrames(this.world);
    }

    onUpdate(): void {
        const live = liveWorldsOf(this.world);
        if (this._framesToLook-- === 0) this.learnWords(live);
        this.forgetChosen(live);
        this.readPointed(live);
        this.paint(live.marked);
        this._frames.draw(live.worlds, live.marked);
    }

    private learnWords({worlds}: LiveWorlds): void {
        this._framesToLook = FRAMES_BETWEEN_LOOKS_FOR_WORDS;
        this._learned.length = 0;
        this._inlineTexts.stream(INLINE_TEXTS, WITH_ENTITY).consume(({entity, inline, interactable}) => {
            if (interactable.disabled && inline.word !== NO_WORD && worlds[inline.world]?.knowsComponent(inline.word) === true) this._learned.push(entity);
        });
        for (const entity of this._learned) this.entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.disabled = false;
    }

    private forgetChosen(live: LiveWorlds): void {
        const {resources} = this.world;
        if (live.chosen === NOTHING_MARKED || resources.getOrCreate(TouchScroll).isDragging || !resources.get(Input).events.some(({type}) => type === "pointerUp")) return;
        const isOnWord = resources.get(UiEvents).of("click").some(({target}) => this.entityManager.getComponent<InlineText>(target, InlineText)?.word === live.chosen.word);
        if (!isOnWord) live.chosen = NOTHING_MARKED;
    }

    private readPointed(live: LiveWorlds): void {
        let pointed: MarkedWord = NOTHING_MARKED;
        this._inlineTexts.stream(INLINE_TEXTS).consume(({inline, state}) => {
            if (inline.word === NO_WORD || state.disabled || !state.hovered && !state.focusVisible) return;
            pointed = inline.word === this._pointed.word && inline.world === this._pointed.world ? this._pointed : {word: inline.word, world: inline.world};
        });
        this._pointed = pointed;
        live.pointed = pointed;
    }

    private paint(marked: MarkedWord): void {
        this._repaints.length = 0;
        this._inlineTexts.stream(INLINE_TEXTS, WITH_ENTITY).consume(({entity, inline, state, interactable}) => {
            const look = lookOf(inline, state, !interactable.disabled, marked);
            if (look !== inline.shown) this._repaints.push({entity, look});
        });
        const palette = paletteOf(this.world);
        for (const {entity, look} of this._repaints) paintInlineText(this.world, entity, this.entityManager.getComponent<InlineText>(entity, InlineText)!, look, palette);
    }
}
