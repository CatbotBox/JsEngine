import type {SmokeFlow} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {ESCAPE_CHORD} from "./editorSmokeSteps";
import {commandPaletteFlow, menusFlow, undoHistoryFlow} from "./menuSmokeFlows";
import {dockingFlow, floatingWindowFlow} from "./dockSmokeFlows";
import {floatingViewportsFlow} from "./viewportSmokeFlows";
import {multipleSceneViewsFlow, sceneOverlayFramesFlow} from "./sceneViewSmokeFlows";
import {uiViewFlow} from "./uiViewSmokeFlows";
import {entityTemplatesFlow, localGlobalFlow, pivotCenterFlow, sceneTabsFlow, snapFlow, spritePatternFlow} from "./sceneEditingSmokeFlows";
import {curveEditorFlow, entitySystemsFlow, tweenPreviewFlow} from "./inspectorSmokeFlows";
import {consoleFlow, dataAssetsFlow} from "./panelSmokeFlows";
import {audioFlow} from "./audioSmokeFlow";
import {inputMapGamepadFlow} from "./inputMapSmokeFlow";
import {buildWindowFlow, multiplayerPlayFlow} from "./projectSettingsSmokeFlows";
import {projectFlows} from "./projectSmokeFlows";

const RECOVERY_ESCAPES = 3;

export function editorSmokeFlows(): SmokeFlow[] {
    return [
        menusFlow,
        commandPaletteFlow,
        dockingFlow,
        floatingWindowFlow,
        floatingViewportsFlow,
        multipleSceneViewsFlow,
        sceneOverlayFramesFlow,
        uiViewFlow,
        pivotCenterFlow,
        snapFlow,
        entityTemplatesFlow,
        spritePatternFlow,
        entitySystemsFlow,
        tweenPreviewFlow,
        curveEditorFlow,
        localGlobalFlow,
        undoHistoryFlow,
        sceneTabsFlow,
        consoleFlow,
        audioFlow,
        dataAssetsFlow,
        inputMapGamepadFlow,
        multiplayerPlayFlow,
        buildWindowFlow,
        ...projectFlows(),
    ];
}

export async function recoverEditor(ui: SmokeUi): Promise<void> {
    for (let press = 0; press < RECOVERY_ESCAPES; press++) await ui.press(ESCAPE_CHORD);
}
