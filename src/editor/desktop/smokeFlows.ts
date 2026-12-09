import type {SmokePage, SmokeUi} from "./smokeUi";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import type {DrawnCoverage} from "./capturedViews";

export interface SmokeWindowPage extends SmokePage {
    readonly id: number;

    bounds(): DockBounds;

    setBounds(bounds: DockBounds): void;

    minimize(): void;

    showInactive(): void;

    close(): void;
}

export interface SmokeViewport {
    readonly id: string;
    readonly windowId: number;
    readonly floating: boolean;
    readonly canvas: boolean;
    readonly drawnPixels: number;
    readonly pixelHash: number;
}

export interface SmokeFile {
    readonly path: string;
    readonly bytes: number;
}

export interface SmokeRegion {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface SmokeHost {
    createTempFolder(): Promise<string>;

    answerFolderPick(path: string): void;

    fileExists(path: string): Promise<boolean>;

    writeFile(path: string, text: string): Promise<void>;

    readTextFile(path: string): Promise<string>;

    filesIn(folder: string): Promise<readonly SmokeFile[]>;

    projectFolder(projectPath: string): string;

    floatingWindows(): readonly SmokeWindowPage[];

    reloadPage(): Promise<void>;

    viewports(): Promise<readonly SmokeViewport[]>;

    drawnCoverageIn(selector: string, region: SmokeRegion): Promise<DrawnCoverage | undefined>;
}

export interface SmokeFlowContext {
    readonly ui: SmokeUi;
    readonly host: SmokeHost;

    note(text: string): void;
}

export interface SmokeFlow {
    readonly name: string;
    readonly requires?: readonly string[];
    readonly budgetMs?: number;

    run(context: SmokeFlowContext): Promise<void>;
}

export interface SmokeFlowResult {
    readonly name: string;
    readonly passed: boolean;
    readonly durationMs: number;
    readonly reason?: string;
    readonly notes?: readonly string[];
}
