import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner} from "@jsengine/engine/network";
import {turnedPicture} from "@jsengine/engine/particles";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobLook} from "../../../generated/resources";
import {Worker} from "../jobComponents";
import {FlyingPiece, GainText} from "./lookComponents";
import {ownWorkerIn} from "./ownWorker";
import {playHeard} from "./strikeEffects";
import {StrikeEffectsSystem} from "./strikeEffectsSystem";

const PIECE_ROWS = {write: {piece: FlyingPiece, position: LocalPosition, sprite: Sprite}};
const TEXT_ROWS = {write: {text: GainText, position: LocalPosition, sprite: Sprite}};
const WITH_ENTITIES = {includeEntity: true} as const;
const WHOLE = 1;
const HALF = 0.5;
const HALF_TURN_RAD = Math.PI;
const HEARD_HERE = 0;

export class FlyingGainsSystem extends System {
    private readonly _pieces = this.createEntityQuery([FlyingPiece, LocalPosition, Sprite]);
    private readonly _texts = this.createEntityQuery([GainText, LocalPosition, Sprite]);
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [StrikeEffectsSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._pieces);
        this.requireAnyForUpdate(this._texts);
    }

    public onUpdate(): void {
        this.flyPieces();
        this.raiseTexts();
    }

    private flyPieces(): void {
        const world = this.world, {flyingPiece: {fliesMs, arcUnits, turnsRad}, sounds} = world.resources.get(JobLook), own = ownWorkerIn(world, this._workers);
        this._pieces.stream(PIECE_ROWS, WITH_ENTITIES).consume(({entity, piece, position, sprite}) => {
            const to = this.entityManager.getComponent<LocalPosition>(piece.owner, LocalPosition), share = Math.min(WHOLE, piece.ageMs / fliesMs);
            if (to === undefined || share === WHOLE) {
                if (piece.owner === own) playHeard(world, sounds.pieceCaught, {isOwn: true, distanceUnits: HEARD_HERE});
                commandBufferOf(world).destroyEntity(entity);
                return;
            }
            const along = share * share;
            position.x = piece.fromX + (to.x - piece.fromX) * along;
            position.y = piece.fromY + (to.y - piece.fromY) * along - arcUnits * Math.sin(share * HALF_TURN_RAD);
            piece.picture ??= sprite.image;
            if (piece.picture !== undefined) sprite.image = turnedPicture(piece.picture, share * turnsRad);
            piece.ageMs += world.loopTiming.tickDeltaMs;
        });
    }

    private raiseTexts(): void {
        const world = this.world, {showsMs, risesUnits} = world.resources.get(JobLook).gainText, tickMs = world.loopTiming.tickDeltaMs;
        this._texts.stream(TEXT_ROWS, WITH_ENTITIES).consume(({entity, text, position, sprite}) => {
            const left = WHOLE - text.ageMs / showsMs;
            if (left <= 0) {
                commandBufferOf(world).destroyEntity(entity);
                return;
            }
            position.y -= risesUnits * left * tickMs / showsMs;
            sprite.opacity = Math.min(WHOLE, left / HALF);
            text.ageMs += tickMs;
        });
    }
}
