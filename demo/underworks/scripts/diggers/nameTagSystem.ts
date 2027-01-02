import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {pixelTextImage, Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {Digger, NameTag} from "./diggerComponents";
import {nameTextOf} from "./diggerNames";
import {namesWithRoom} from "./nameRoom";
import type {NamedSpot} from "./nameRoom";

const HIDDEN = 0;
const SHOWN = 1;
const HALF = 0.5;
const OWN_DISTANCE = -1;
const DIGGER_ROWS = {read: {owner: GhostOwner, position: LocalPosition}};
const TAG_ROWS = {read: {parent: Parent}, write: {tag: NameTag, sprite: Sprite}};
const FADE_ROWS = {write: {tag: NameTag, sprite: Sprite}};

interface TaggedSpot extends NamedSpot {
    readonly tag: NameTag;
}

export class NameTagSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GhostOwner, LocalPosition]);
    private readonly _tags = this.createEntityQuery([NameTag, Sprite, Parent]);
    private readonly _spots: TaggedSpot[] = [];
    private _localOwner = 0;
    private _ownX = 0;
    private _ownY = 0;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
        this.requireAnyForUpdate(this._tags);
    }

    public onUpdate(): void {
        const config = this.world.resources.get(UnderworksConfig), spots = this._spots;
        this.findOwnDigger();
        spots.length = 0;
        this._tags.stream(TAG_ROWS).consume(({parent, tag, sprite}) => this.writeName(config, parent.entity, tag, sprite));
        const shown = namesWithRoom(spots, config.names.mostShown);
        for (const spot of spots) spot.tag.isWanted = shown.has(spot);
        this.fade(this.world.loopTiming.tickDeltaMs / config.names.fadeMs);
    }

    private findOwnDigger(): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._diggers.stream(DIGGER_ROWS).consume(({owner, position}) => {
            if (owner.connectionId !== this._localOwner) return;
            this._ownX = position.x;
            this._ownY = position.y;
        });
    }

    private writeName(config: UnderworksConfig, digger: Parent["entity"], tag: NameTag, sprite: Sprite): typeof Unchanged | undefined {
        const entities = this.entityManager, {names} = config, position = entities.getComponent<LocalPosition>(digger, LocalPosition);
        const named = entities.getComponent<Digger>(digger, Digger), owner = entities.getComponent<GhostOwner>(digger, GhostOwner);
        if (position === undefined || named === undefined || owner === undefined) return Unchanged;
        const text = nameTextOf(config, named), isOwn = owner.connectionId === this._localOwner, isNew = tag.shownText !== text || tag.shownAsOwn !== isOwn;
        if (isNew) {
            sprite.image = pixelTextImage(text, {color: isOwn ? names.ownRgb : names.rgb, outlineColor: names.outlineRgb, pixelsPerUnit: names.pixelsPerUnit});
            tag.shownText = text;
            tag.shownAsOwn = isOwn;
        }
        const {x, y} = position, distance = isOwn ? OWN_DISTANCE : Math.hypot(x - this._ownX, y - this._ownY);
        this._spots.push({tag, x, y, halfWidthUnits: HALF * (sprite.image?.widthUnits ?? 0), distance, isShown: tag.isWanted});
        return isNew ? undefined : Unchanged;
    }

    private fade(share: number): void {
        this._tags.stream(FADE_ROWS).consume(({tag, sprite}) => {
            const opacity = tag.isWanted ? Math.min(SHOWN, sprite.opacity + share) : Math.max(HIDDEN, sprite.opacity - share);
            if (opacity === sprite.opacity) return Unchanged;
            sprite.opacity = opacity;
            return undefined;
        });
    }
}
