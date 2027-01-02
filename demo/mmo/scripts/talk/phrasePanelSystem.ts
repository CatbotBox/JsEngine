import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {GhostOwner, localGhostOwnerOf, NetworkClient} from "@jsengine/engine/network";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {UiEvents, writeUiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {TalkConfig} from "../../generated/resources";
import {openScreenOf} from "../screens/openScreen";
import {ScreenName} from "../screens/screenNames";
import {playsAlone} from "../session";
import {PHRASE} from "./phraseMessage";
import {PhraseButton, Saying} from "./talkComponents";

const TALK_CONFIG_FILE = "assets/talk.asset.json";
const PANEL_PREFAB_FIELD = "TalkConfig.panelPrefab";
const PANEL_PIECE = "mmo.phrases";
const BUTTON_ROWS = {read: {button: PhraseButton}};
const SPEAKER_ROWS = {read: {owner: GhostOwner}, write: {saying: Saying}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOT_FOUND = -1;

export class PhrasePanelSystem extends System {
    private readonly _buttons = this.createEntityQuery([PhraseButton]);
    private readonly _speakers = this.createEntityQuery([Saying, GhostOwner]);
    private readonly _panel = new SpawnedPiece(this, PANEL_PIECE);
    private _actions!: ProjectInputActions;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(TalkConfig);
        this.requireAnyForUpdate(this._speakers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources} = this.world, config = resources.get(TalkConfig), input = resources.get(Input), {talk, sayFirst, saySecond, sayThird, sayFourth} = this._actions;
        if (!this._panel.exists) this._panel.spawn(requirePrefab(config.panelPrefab, PANEL_PREFAB_FIELD, TALK_CONFIG_FILE));
        const screen = openScreenOf(this.world);
        if (input.actionPressed(talk)) screen.toggle(ScreenName.Talk);
        const pressed = [sayFirst, saySecond, sayThird, sayFourth].findIndex(action => input.actionPressed(action)), clicked = this.writeAndFindClicked(config);
        const phrase = clicked ?? (pressed === NOT_FOUND ? undefined : pressed);
        if (phrase !== undefined && phrase < config.phrases.length) {
            this.say(phrase);
            if (screen.is(ScreenName.Talk)) screen.close();
        }
        this._panel.show(screen.is(ScreenName.Talk));
    }

    private writeAndFindClicked({phrases}: TalkConfig): number | undefined {
        const events = this.world.resources.tryGet(UiEvents);
        let clicked: number | undefined;
        this._buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button: {phrase}}) => {
            writeUiText(this.world, entity, phrases[phrase] ?? "");
            if (events?.clicked(entity) === true) clicked = phrase;
        });
        return clicked;
    }

    private say(phrase: number): void {
        if (!playsAlone(this.world)) {
            this.world.resources.get(NetworkClient).send(PHRASE, {phrase});
            return;
        }
        const own = localGhostOwnerOf(this.world);
        this._speakers.stream(SPEAKER_ROWS).consume(({owner, saying}) => {
            if (owner.connectionId !== own) return;
            saying.phrase = phrase;
            saying.times++;
        });
    }
}
