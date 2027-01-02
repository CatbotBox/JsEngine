import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer} from "@jsengine/engine/network";
import {TalkConfig} from "../../generated/resources";
import {PHRASE} from "./phraseMessage";
import {Saying} from "./talkComponents";

const SPEAKER_ROWS = {read: {owner: GhostOwner}, write: {saying: Saying}};

export class HearPhraseSystem extends System {
    private readonly _speakers = this.createEntityQuery([Saying, GhostOwner]);
    private _listensTo: NetworkServer | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(TalkConfig);
    }

    public onUpdate(): void {
        const server = this.world.resources.get(NetworkServer);
        if (server === this._listensTo) return;
        this._listensTo = server;
        server.receive(PHRASE, ({phrase}, {id}) => this.say(id, phrase));
    }

    public say(connectionId: number, phrase: number): void {
        if (phrase >= this.world.resources.get(TalkConfig).phrases.length) return;
        this._speakers.stream(SPEAKER_ROWS).consume(({owner, saying}) => {
            if (owner.connectionId !== connectionId) return Unchanged;
            saying.phrase = phrase;
            saying.times++;
            return undefined;
        });
    }
}
