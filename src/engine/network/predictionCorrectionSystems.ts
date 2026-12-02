import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {LocalToWorld} from "../translation/localToWorld";
import {predictionCorrectionSettingsOf} from "./networkSettings";
import {PredictedGhost} from "./predictedGhost";
import {SpriteBoundsSystem} from "../rendering/2d/spriteBoundsSystem";
import {TransformInterpolationBlendSystem} from "../rendering/transformInterpolationBlendSystem";
import {TransformInterpolationRestoreSystem} from "../rendering/transformInterpolationRestoreSystem";
import {WorldSpaceRenderBoundsComputeSystem} from "../rendering/worldSpaceRenderBoundsComputeSystem";
import type {SystemCtor} from "../core/system";

type CorrectionSpan = ColumnSpan<"localToWorld" | "predicted">;

const CORRECTION_SPANS = {write: {localToWorld: LocalToWorld, predicted: PredictedGhost}};
const NO_FRACTION_LEFT = 0;
const NO_MS = 0;

export class PredictionCorrectionDrawSystem extends System {
    private readonly predicted = this.createEntityQuery([PredictedGhost, LocalToWorld]);
    private smoothingMs = NO_MS;
    private frameMs = NO_MS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TransformInterpolationBlendSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SpriteBoundsSystem, WorldSpaceRenderBoundsComputeSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.predicted);
    }

    public onUpdate(): void {
        this.smoothingMs = predictionCorrectionSettingsOf(this.world).correctionSmoothingMs;
        this.frameMs = this.world.time.frameDeltaTimeMs;
        this.predicted.stream(CORRECTION_SPANS).consumeSpans(this.draw);
    }

    private readonly draw = (span: CorrectionSpan): typeof Unchanged | undefined => {
        const matrices = span.cols.localToWorld!, ghosts = span.stores.predicted!, smoothingMs = this.smoothingMs, frameMs = this.frameMs;
        let drawn = false;
        for (let i = span.start; i < span.end; i++) {
            const ghost = ghosts.get(i) as PredictedGhost;
            if (!ghost.hasCorrection) continue;
            const left = ghost.correctionFractionLeft(smoothingMs);
            if (left === NO_FRACTION_LEFT) {
                ghost.clearCorrection();
                continue;
            }
            const m = i << MAT4_FLOATS_SHIFT;
            ghost.simulatedXUnits = matrices[m + MAT4_TRANSLATION_X];
            ghost.simulatedYUnits = matrices[m + MAT4_TRANSLATION_Y];
            ghost.simulatedZUnits = matrices[m + MAT4_TRANSLATION_Z];
            matrices[m + MAT4_TRANSLATION_X] += ghost.correctionXUnits * left;
            matrices[m + MAT4_TRANSLATION_Y] += ghost.correctionYUnits * left;
            matrices[m + MAT4_TRANSLATION_Z] += ghost.correctionZUnits * left;
            ghost.isCorrectionDrawn = true;
            ghost.correctionElapsedMs += frameMs;
            drawn = true;
        }
        return drawn ? undefined : Unchanged;
    };
}

export class PredictionCorrectionRestoreSystem extends System {
    private readonly predicted = this.createEntityQuery([PredictedGhost, LocalToWorld]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationRestoreSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.predicted);
    }

    public onUpdate(): void {
        this.predicted.stream(CORRECTION_SPANS).consumeSpans(this.restore);
    }

    private readonly restore = (span: CorrectionSpan): typeof Unchanged | undefined => {
        const matrices = span.cols.localToWorld!, ghosts = span.stores.predicted!;
        let restored = false;
        for (let i = span.start; i < span.end; i++) {
            const ghost = ghosts.get(i) as PredictedGhost;
            if (!ghost.isCorrectionDrawn) continue;
            const m = i << MAT4_FLOATS_SHIFT;
            matrices[m + MAT4_TRANSLATION_X] = ghost.simulatedXUnits;
            matrices[m + MAT4_TRANSLATION_Y] = ghost.simulatedYUnits;
            matrices[m + MAT4_TRANSLATION_Z] = ghost.simulatedZUnits;
            ghost.isCorrectionDrawn = false;
            restored = true;
        }
        return restored ? undefined : Unchanged;
    };
}
