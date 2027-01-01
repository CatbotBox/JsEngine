import type {Entity, World} from "@jsengine/engine/core";
import type {MarkdownSpan} from "@jsengine/engine/markdown";
import type {TextColor} from "@jsengine/engine/rendering";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import type {BoxRun, FlowRun} from "../flow/flowRun";
import {FlowText, UNSCALED} from "../flow/flowText";
import {NO_WORLD} from "../flow/inlineText";
import {pressLook, valueLook} from "../live/keyLook";
import type {KeyPlace} from "../live/keyLook";
import {LiveKey} from "../live/liveKey";
import type {KeyRole} from "../live/liveKey";
import type {LivePage} from "../live/livePage";
import type {FontWidths} from "../look/textWidth";
import type {UiNodes} from "../look/uiNodes";
import type {LiveName} from "../text/exampleMarker";
import type {ReaderPage} from "../text/pageTexts";
import type {ValueScope} from "../text/valueScope";
import type {DocsPalette} from "../../generated/resources";
import {scopeNear, worldForNames, worldNear} from "./pageWorlds";
import {sentenceRuns} from "./sentenceRuns";

export interface PartsPlan {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly page: ReaderPage;
    readonly live: LivePage;
    readonly repositoryUrl: string;
    readonly isByTouch: boolean;
}

export interface SentenceLook {
    readonly colour: TextColor;
    readonly font?: UiRichTextFont;
    readonly scale?: number;
    readonly lineGapRows?: number;
}

export class PageParts {
    public readonly texts: FlowText[] = [];
    public readonly keys = new Map<Entity, LiveKey>();
    private _blockTexts: FlowText[] = [];
    private _block = 0;
    private _world = NO_WORLD;
    private _namesWorld = NO_WORLD;

    public constructor(public readonly plan: PartsPlan) {
    }

    public get world(): number {
        return this._world;
    }

    public get namesWorld(): number {
        return this._namesWorld;
    }

    public takeBlockTexts(): readonly FlowText[] {
        const texts = this._blockTexts;
        this._blockTexts = [];
        return texts;
    }

    public startBlock(index: number): void {
        const {page: {blocks}, live} = this.plan;
        this._block = index;
        this._world = worldNear(blocks, live.plans, index);
        this._namesWorld = worldForNames(blocks, live.plans, index);
    }

    public sentence(parent: Entity, spans: readonly MarkdownSpan[], columns: number, look: SentenceLook): Entity {
        return this.flow(parent, this.runsOf(spans, look), columns, look);
    }

    public runsOf(spans: readonly MarkdownSpan[], {colour, font = "prose"}: SentenceLook): readonly FlowRun[] {
        const {page: {address, blocks}, palette, repositoryUrl} = this.plan;
        return sentenceRuns(spans, colour, font, {
            address, repositoryUrl, palette, world: this._world, namesWorld: this._namesWorld,
            valueRun: (name, text) => this.valueRun(name, scopeNear(blocks, this._block, name), "sentence", text),
            pressRun: (action, text) => this.keyRun({kind: "press", action, text}, "sentence"),
        });
    }

    public valueRun(name: LiveName, scope: ValueScope, place: KeyPlace, text?: string): BoxRun {
        return this.keyRun({kind: "value", value: this.plan.live.worlds[this._world].valueFor(name, scope, text)}, place);
    }

    public flow(parent: Entity, runs: readonly FlowRun[], columns: number, {scale = UNSCALED, lineGapRows = this.plan.nodes.metrics.lineGapRows}: Partial<SentenceLook> = {}): Entity {
        return this.keep(new FlowText(this.plan.world, this.plan.nodes, this.plan.widths, parent, runs, {columns, scale, lineGapRows, breaking: "atSpaces"}));
    }

    public lines(parent: Entity, runs: readonly FlowRun[], columns: number): Entity {
        const {world, nodes, widths} = this.plan;
        return this.keep(new FlowText(world, nodes, widths, parent, runs, {columns, scale: UNSCALED, lineGapRows: nodes.metrics.codeLineGapRows, breaking: "atBreaksOnly"}));
    }

    private keyRun(role: KeyRole, place: KeyPlace): BoxRun {
        const {palette} = this.plan, index = this._world;
        return {
            kind: "box",
            boxIn: parent => {
                const key = new LiveKey(this.plan, parent, index, role, role.kind === "value" ? valueLook(palette, place) : pressLook(palette));
                this.keys.set(key.face, key);
                return key;
            },
        };
    }

    private keep(text: FlowText): Entity {
        this._blockTexts.push(text);
        if (text.changesWidth) this.texts.push(text);
        return text.entity;
    }
}
