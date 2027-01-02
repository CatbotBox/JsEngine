import {playVariedSound} from "@jsengine/engine/audio";
import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalScale, Parent} from "@jsengine/engine/translation";
import {TalkConfig} from "../../generated/resources";
import {bubbleImage} from "./bubbleImage";
import {NOT_HEARD_YET, Saying, SpeechBubble} from "./talkComponents";

const BUBBLE_ROWS = {read: {parent: Parent}, write: {bubble: SpeechBubble, sprite: Sprite, scale: LocalScale}};
const HIDDEN = 0;
const SHOWN = 1;
const JUST_NOW_MS = 0;
const FULL_SIZE = 1;

export class SpeechBubbleSystem extends System {
    private readonly _bubbles = this.createEntityQuery([SpeechBubble, Parent, Sprite, LocalScale]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(TalkConfig);
        this.requireAnyForUpdate(this._bubbles);
    }

    public onUpdate(): void {
        const config = this.world.resources.get(TalkConfig), {showsMs, growsMs, fadesMs} = config.bubble, tickMs = this.world.loopTiming.tickDeltaMs;
        this._bubbles.stream(BUBBLE_ROWS).consume(({parent, bubble, sprite, scale}) => {
            const saying = this.entityManager.getComponent<Saying>(parent.entity, Saying);
            if (saying === undefined) return Unchanged;
            if (bubble.heardTimes === NOT_HEARD_YET) bubble.heardTimes = saying.times;
            if (bubble.heardTimes !== saying.times) {
                bubble.heardTimes = saying.times;
                bubble.sinceSaidMs = JUST_NOW_MS;
                sprite.image = bubbleImage(config.phrases[saying.phrase], config.bubble);
                playVariedSound(this.world, config.bubble.sound);
            }
            const left = showsMs - bubble.sinceSaidMs;
            if (left <= 0 && sprite.opacity === HIDDEN) return Unchanged;
            bubble.sinceSaidMs += tickMs;
            sprite.opacity = Math.max(HIDDEN, Math.min(SHOWN, left / fadesMs));
            scale.x = scale.y = Math.min(FULL_SIZE, bubble.sinceSaidMs / growsMs);
            return undefined;
        });
    }
}
