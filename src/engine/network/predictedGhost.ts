import {Component} from "../core/component";

const NO_UNITS = 0;
const NO_ELAPSED_MS = 0;
const NONE_LEFT = 0;
const ALL_LEFT = 1;

export class PredictedGhost extends Component {
    public correctionXUnits = NO_UNITS;
    public correctionYUnits = NO_UNITS;
    public correctionZUnits = NO_UNITS;
    public correctionElapsedMs = NO_ELAPSED_MS;
    public simulatedXUnits = NO_UNITS;
    public simulatedYUnits = NO_UNITS;
    public simulatedZUnits = NO_UNITS;
    public isCorrectionDrawn = false;

    public get hasCorrection(): boolean {
        return this.correctionXUnits !== NO_UNITS || this.correctionYUnits !== NO_UNITS || this.correctionZUnits !== NO_UNITS;
    }

    public correctionFractionLeft(smoothingMs: number): number {
        if (!(smoothingMs > NO_ELAPSED_MS)) return NONE_LEFT;
        return Math.max(NONE_LEFT, ALL_LEFT - this.correctionElapsedMs / smoothingMs);
    }

    public restartCorrection(xUnits: number, yUnits: number, zUnits: number): void {
        this.correctionXUnits = xUnits;
        this.correctionYUnits = yUnits;
        this.correctionZUnits = zUnits;
        this.correctionElapsedMs = NO_ELAPSED_MS;
    }

    public clearCorrection(): void {
        this.restartCorrection(NO_UNITS, NO_UNITS, NO_UNITS);
    }
}
