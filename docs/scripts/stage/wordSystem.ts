import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {NOT_IN_TREE, UiState, UiTreeIndex} from "@jsengine/engine/ui";
import {UiRichText, UiRichTextLink} from "@jsengine/engine/ui/richText";
import type {UiRichTextSpan} from "@jsengine/engine/ui/richText";
import type {ComponentSchemaRegistry} from "@jsengine/engine/scene";
import {paletteOf} from "../look/readerLook";
import type {BuiltPage} from "../page/pageBuilder";
import {CODE_FONT} from "../page/pageBuilder";
import {readerOf} from "../shell/reader";
import type {ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {componentLinkTo, componentOfLink} from "./componentLinks";
import {NO_WORD, stageOf} from "./stage";
import {ReaderStageSystem} from "./stageSystem";

const NO_LINK = "";
const UNWRAPPED = "none";

interface LinkedWords {
    readonly built: BuiltPage;
    readonly registry: ComponentSchemaRegistry | undefined;
    readonly chosen: string;
}

export class ReaderWordSystem extends ReaderSystem {
    private readonly _texts = this.createEntityQuery([UiRichText]);
    private readonly _links = this.createEntityQuery([UiRichTextLink, UiState]);
    private _linked: LinkedWords | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderStageSystem];
    }

    onUpdate(): void {
        const stage = stageOf(this.world), {shown} = readerOf(this.world);
        if (shown === undefined) return;
        const registry = stage.exampleWorld?.registry, {built} = shown, chosen = stage.chosenWord;
        const isLinked = this._linked?.built === built && this._linked.chosen === chosen && (registry === undefined || this._linked.registry === registry);
        if (!isLinked && registry !== undefined && this.link(shown, registry, chosen)) this._linked = {built, registry, chosen};
        let hovered = NO_WORD;
        this._links.stream({read: {link: UiRichTextLink, state: UiState}}).consume(({link, state}) => {
            if (state.hovered || state.focusVisible) hovered = componentOfLink(link.link) ?? hovered;
        });
        stage.hoveredWord = hovered;
    }

    private link({article}: ShownPage, registry: ComponentSchemaRegistry, chosen: string): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex), top = tree?.indexOf(article) ?? NOT_IN_TREE;
        if (tree === undefined || top === NOT_IN_TREE) return false;
        const {accent, marked, line, raised} = paletteOf(this.world), entities: Entity[] = [];
        this._texts.stream({}, {includeEntity: true}).consume(({entity}) => {
            const node = tree.indexOf(entity);
            if (node > top && node < tree.subtreeEnd[top]) entities.push(entity);
        });
        for (const entity of entities) {
            const text = this.entityManager.getComponent<UiRichText>(entity, UiRichText)!;
            if (text.wrap === UNWRAPPED || !text.spans.some(span => this.namesComponent(span, registry))) continue;
            text.spans = text.spans.map((span): UiRichTextSpan => this.namesComponent(span, registry)
                ? {...span, link: componentLinkTo(span.text), ...(span.text === chosen ? {foreground: marked, background: line} : {foreground: accent, background: raised})}
                : span);
        }
        return true;
    }

    private namesComponent({text, font, link}: UiRichTextSpan, registry: ComponentSchemaRegistry): boolean {
        const isFree = link === undefined || link === NO_LINK || componentOfLink(link) !== undefined;
        return font === CODE_FONT && isFree && registry.byName(text) !== undefined;
    }
}
