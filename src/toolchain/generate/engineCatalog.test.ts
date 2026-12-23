import {join, resolve} from "path";
import * as ts from "typescript";
import {describe, expect, test} from "../../engine/testing/harness";
import {inputMapFieldsBindGamepad} from "../../engine/input/inputMapFieldsBindGamepad";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments} from "../publicEntryPoints";
import {ENGINE_CATALOG, ENGINE_CODE_EXPORTS, ENGINE_SYSTEM_CLASSES, ENGINE_SYSTEM_LISTS, engineSystemGroupOf, engineSystemListsContaining} from "./engineCatalog";
import {compareText, projectCompilerOptions} from "./projectSources";

const SOURCE_FOLDER = resolve(__dirname, "..", "..");
const ENGINE_SYSTEM_BASE_CLASS = "System";
const TYPE_CHECKING_TEST_TIMEOUT_MS = 30_000;

interface SystemClassesByAbstractness {
    readonly concrete: readonly string[];
    readonly abstract: readonly string[];
}

function extendsEngineSystem(checker: ts.TypeChecker, symbol: ts.Symbol): boolean {
    for (let current: ts.Symbol | undefined = symbol; current !== undefined;) {
        const declared = checker.getDeclaredTypeOfSymbol(current);
        const base = declared.isClassOrInterface() ? checker.getBaseTypes(declared)[0]?.symbol : undefined;
        if (base?.name === ENGINE_SYSTEM_BASE_CLASS) return true;
        current = base;
    }
    return false;
}

function systemClassesExportedBy(entryPoints: readonly string[]): SystemClassesByAbstractness {
    const files = entryPoints.map(entryPoint => join(SOURCE_FOLDER, ...entryPointSegments(entryPoint), ENTRY_POINT_BARREL_FILE));
    const program = ts.createProgram(files, projectCompilerOptions());
    const checker = program.getTypeChecker();
    const concrete = new Set<string>();
    const abstract = new Set<string>();
    for (const file of files) {
        const sourceFile = program.getSourceFile(file);
        const moduleSymbol = sourceFile === undefined ? undefined : checker.getSymbolAtLocation(sourceFile);
        for (const exported of moduleSymbol === undefined ? [] : checker.getExportsOfModule(moduleSymbol)) {
            const symbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
            const declaration = symbol.declarations?.find(ts.isClassDeclaration);
            if (declaration === undefined || !extendsEngineSystem(checker, symbol)) continue;
            const isAbstract = (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Abstract) !== 0;
            (isAbstract ? abstract : concrete).add(exported.name);
        }
    }
    return {concrete: [...concrete].sort(compareText), abstract: [...abstract].sort(compareText)};
}

describe("engine system lists", () => {
    test("the lists in order: physics (any collider or PhysicsBody, or code naming ContactEvents or PhysicsCasts), capsule colliders (CapsuleCollider), rigid bodies (PhysicsBody), angular motion (AngularVelocity), the pan camera (PanCamera), the fly camera (FlyCamera), then the UI lists from engine/ui: UI input brought by any interactive UI component or code naming UiEvents, the scroll layout systems by a scroll region or a widget that makes one, the screen fit systems by UiScreenFit (as data or named by code), the button system by a button-based widget, the popup systems by a popup or a widget that opens one, the modal, tooltip, list and tree view systems by their components, the list systems also by a tree view, the drag-and-drop systems by a draggable, a drop target or a tree view, the tooltip systems also by a menu, the number field systems also by a vector field, the button and popup systems also by a colour field, the split, tabs and drag-and-drop systems also by a dock, and each widget's systems by its own component, then the sprite and text animation lists, then audio (any audio component or AudioMixer), then each tween's systems by its own component, then gamepads (GamepadSettings, GamepadLayouts, code naming Gamepads, or an InputMap binding a pad), then touch controls (TouchControls, as data or named by code), then the host window (code naming HostWindow), then networking (NetworkConnection, NetworkSettings, Ghost, GhostOwner, ActionInput, or code naming NetworkClient, NetworkServer, ActionInput or GhostOwner), then lag compensation (LagCompensated, as data or named by code), then tasks (code naming startTask, TaskComponent, SceneLoadTask, startSceneLoad, startHostedWorld or HostedWorldTask), then hosted worlds (code naming startHostedWorld or HostedWorldTask)", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {
                source: {entryPoint: "engine/physics", name: "PHYSICS_SYSTEMS"},
                broughtBy: ["SphereCollider", "AABBCollider", "BoxCollider", "CapsuleCollider", "PhysicsBody"],
                broughtByCode: ["ContactEvents", "PhysicsCasts"],
            },
            {source: {entryPoint: "engine/physics", name: "CAPSULE_COLLIDER_SYSTEMS"}, broughtBy: ["CapsuleCollider"]},
            {source: {entryPoint: "engine/physics", name: "RIGID_BODY_SYSTEMS"}, broughtBy: ["PhysicsBody"]},
            {source: {entryPoint: "engine/motion", name: "ANGULAR_MOTION_SYSTEMS"}, broughtBy: ["AngularVelocity"]},
            {source: {entryPoint: "engine/cameraControllers/2d", name: "PAN_CAMERA_SYSTEMS"}, broughtBy: ["PanCamera"]},
            {source: {entryPoint: "engine/cameraControllers/3d", name: "FLY_CAMERA_SYSTEMS"}, broughtBy: ["FlyCamera"]},
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: [
                    "UiInteractable", "UiButton", "UiToggle", "UiSlider", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiNumberField", "UiVectorField", "UiColorField", "UiDropdown",
                    "UiPopup", "UiModal", "UiTooltip", "UiHitTest", "UiList", "UiTreeView", "UiDraggable", "UiDropTarget", "UiMenu", "UiMenuBar", "UiSplit", "UiTabs", "UiDock", "UiFoldout", "UiPicker", "UiAudioPreview", "UiCurveGraph", "UiGrid", "UiToast", "UiTextArea", "UiBlocksGameInput",
                ],
                broughtByCode: ["UiEvents"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SCROLL_LAYOUT_SYSTEMS"},
                broughtBy: ["UiScroll", "UiDropdown", "UiList", "UiTreeView", "UiTabs", "UiDock", "UiPicker", "UiGrid"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SCREEN_FIT_SYSTEMS"},
                broughtBy: ["UiScreenFit"],
                broughtByCode: ["UiScreenFit"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_BUTTON_SYSTEMS"},
                broughtBy: ["UiButton", "UiToggle", "UiSlider", "UiDropdown", "UiColorField", "UiAudioPreview"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TOGGLE_SYSTEMS"},
                broughtBy: ["UiToggle"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SLIDER_SYSTEMS"},
                broughtBy: ["UiSlider"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_NUMBER_FIELD_SYSTEMS"},
                broughtBy: ["UiNumberField", "UiVectorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_VECTOR_FIELD_SYSTEMS"},
                broughtBy: ["UiVectorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_POPUP_SYSTEMS"},
                broughtBy: ["UiPopup", "UiDropdown", "UiTooltip", "UiMenu", "UiMenuBar", "UiColorField", "UiPicker"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_COLOR_FIELD_SYSTEMS"},
                broughtBy: ["UiColorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DROPDOWN_SYSTEMS"},
                broughtBy: ["UiDropdown"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_MODAL_SYSTEMS"},
                broughtBy: ["UiModal"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TOOLTIP_SYSTEMS"},
                broughtBy: ["UiTooltip", "UiMenu", "UiMenuBar"],
            },
            {source: {entryPoint: "engine/ui/audio", name: "UI_AUDIO_PREVIEW_SYSTEMS"}, broughtBy: ["UiAudioPreview"]},
            {source: {entryPoint: "engine/ui/curve", name: "UI_CURVE_GRAPH_SYSTEMS"}, broughtBy: ["UiCurveGraph"]},
            {source: {entryPoint: "engine/ui/grid", name: "UI_GRID_SYSTEMS"}, broughtBy: ["UiGrid"]},
            {source: {entryPoint: "engine/ui/notice", name: "UI_TOAST_SYSTEMS"}, broughtBy: ["UiToast"]},
            {source: {entryPoint: "engine/ui/textArea", name: "UI_TEXT_AREA_SYSTEMS"}, broughtBy: ["UiTextArea"]},
            {
                source: {entryPoint: "engine/ui", name: "UI_LIST_SYSTEMS"},
                broughtBy: ["UiList", "UiTreeView", "UiPicker", "UiGrid"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TREE_VIEW_SYSTEMS"},
                broughtBy: ["UiTreeView"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DRAG_DROP_SYSTEMS"},
                broughtBy: ["UiDraggable", "UiDropTarget", "UiTreeView", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_MENU_SYSTEMS"},
                broughtBy: ["UiMenu", "UiMenuBar"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SPLIT_SYSTEMS"},
                broughtBy: ["UiSplit", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TABS_SYSTEMS"},
                broughtBy: ["UiTabs", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DOCK_SYSTEMS"},
                broughtBy: ["UiDock"],
            },
            {source: {entryPoint: "engine/ui", name: "UI_FOLDOUT_SYSTEMS"}, broughtBy: ["UiFoldout"]},
            {source: {entryPoint: "engine/ui", name: "UI_PICKER_SYSTEMS"}, broughtBy: ["UiPicker"]},
            {source: {entryPoint: "engine/animation", name: "SPRITE_ANIMATION_SYSTEMS"}, broughtBy: ["SpriteAnimator"]},
            {
                source: {entryPoint: "engine/audio", name: "AUDIO_SYSTEMS"},
                broughtBy: ["AudioSource", "AudioOneShot", "AudioListener", "AudioMixer", "UiAudioPreview"],
                broughtByCode: ["MusicPlayer"],
            },
            {
                source: {entryPoint: "engine/audio/music", name: "MUSIC_PLAYER_SYSTEMS"},
                broughtBy: [],
                broughtByCode: ["MusicPlayer"],
            },
            {source: {entryPoint: "engine/animation", name: "TWEEN_POSITION_SYSTEMS"}, broughtBy: ["TweenPosition"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SCALE_SYSTEMS"}, broughtBy: ["TweenScale"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_ROTATION_SYSTEMS"}, broughtBy: ["TweenRotation"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_TINT_SYSTEMS"}, broughtBy: ["TweenSpriteTint"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_OPACITY_SYSTEMS"}, broughtBy: ["TweenSpriteOpacity"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_OFFSET_SYSTEMS"}, broughtBy: ["TweenUiOffset"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_IMAGE_OPACITY_SYSTEMS"}, broughtBy: ["TweenUiImageOpacity"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_IMAGE_TINT_SYSTEMS"}, broughtBy: ["TweenUiImageTint"]},
            {
                source: {entryPoint: "engine/input", name: "GAMEPAD_SYSTEMS"},
                broughtBy: ["GamepadSettings", "GamepadLayouts"],
                broughtByCode: ["Gamepads"],
                broughtByData: [{typeName: "InputMap", matches: inputMapFieldsBindGamepad}],
            },
            {
                source: {entryPoint: "engine/input", name: "TOUCH_CONTROL_SYSTEMS"},
                broughtBy: ["TouchControls"],
                broughtByCode: ["TouchControls"],
            },
            {
                source: {entryPoint: "engine/input", name: "LAST_INPUT_DEVICE_SYSTEMS"},
                broughtBy: [],
                broughtByCode: ["LastInputDevice", "lastInputDeviceOf"],
            },
            {
                source: {entryPoint: "engine/hostWindow", name: "HOST_WINDOW_SYSTEMS"},
                broughtBy: [],
                broughtByCode: ["HostWindow"],
            },
            {
                source: {entryPoint: "engine/network", name: "NETWORK_SYSTEMS"},
                broughtBy: ["NetworkConnection", "NetworkSettings", "Ghost", "GhostOwner", "ActionInput"],
                broughtByCode: ["NetworkClient", "NetworkServer", "ActionInput", "GhostOwner"],
            },
            {
                source: {entryPoint: "engine/network", name: "LAG_COMPENSATION_SYSTEMS"},
                broughtBy: ["LagCompensated"],
                broughtByCode: ["LagCompensated"],
            },
            {
                source: {entryPoint: "engine/tasks", name: "TASK_SYSTEMS"},
                broughtBy: [],
                broughtByCode: ["startTask", "TaskComponent", "SceneLoadTask", "startSceneLoad", "startHostedWorld", "HostedWorldTask"],
            },
            {
                source: {entryPoint: "engine/hostedWorlds", name: "HOSTED_WORLD_SYSTEMS"},
                broughtBy: [],
                broughtByCode: ["startHostedWorld", "HostedWorldTask"],
            },
        ]);
        const gamepadRules = ENGINE_SYSTEM_LISTS.find(list => list.source.name === "GAMEPAD_SYSTEMS")?.broughtByData ?? [];
        expect(gamepadRules.map(rule => rule.typeName)).toEqual(["InputMap"]);
        expect(gamepadRules[0].matches).toBe(inputMapFieldsBindGamepad);
    });

    test("a system class maps to the lists that bring it, and a system no component owns to none", () => {
        expect(engineSystemListsContaining("PanCameraSystem").map(list => list.source.name)).toEqual(["PAN_CAMERA_SYSTEMS"]);
        expect(engineSystemListsContaining("FlyCameraSystem").map(list => list.source.name)).toEqual(["FLY_CAMERA_SYSTEMS"]);
        expect(engineSystemListsContaining("MotionSystem")).toEqual([]);
    });

    test("opening a context menu from code brings the menu component", () => {
        expect(ENGINE_CODE_EXPORTS).toEqual([{source: {entryPoint: "engine/ui", name: "openUiContextMenu"}, brings: "UiMenu"}]);
    });

    test("every name that brings a system list is an engine component or resource the project's code can name", () => {
        const types = new Set(ENGINE_CATALOG.filter(schema => (schema.role === "component" || schema.role === "resource") && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !types.has(name))).toEqual([]);
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtByData ?? []).map(rule => rule.typeName).filter(name => !types.has(name))).toEqual([]);
    });
});

describe("engine systems a project can include by name", () => {
    test("names each system class an engine barrel exports, with the barrel that exports it", () => {
        expect(ENGINE_SYSTEM_CLASSES.get("MotionSystem")).toEqual({entryPoint: "engine/motion", name: "MotionSystem"});
        expect(ENGINE_SYSTEM_CLASSES.get("PanCameraSystem")).toEqual({entryPoint: "engine/cameraControllers/2d", name: "PanCameraSystem"});
        expect(ENGINE_SYSTEM_CLASSES.get("QuitSystemGroup")).toEqual({entryPoint: "engine/core", name: "QuitSystemGroup"});
    });

    test("holds exactly the non-abstract System subclasses its barrels export, leaving out the abstract bases", () => {
        const entryPoints = [...new Set([...ENGINE_SYSTEM_CLASSES.values()].map(source => source.entryPoint))];
        const exported = systemClassesExportedBy(entryPoints);
        expect([...ENGINE_SYSTEM_CLASSES.keys()].sort(compareText)).toEqual(exported.concrete);
        expect(exported.abstract).toEqual(["PresentationSystemGroup", "RerunSystem", "SystemGroup"]);
    }, TYPE_CHECKING_TEST_TIMEOUT_MS);

    test("names the group each engine system runs in, with the root group for systems that name none", () => {
        expect(["MotionSystem", "InputSystem", "System", "RerunSystem", "BeforeTranslationSystemGroup"].map(engineSystemGroupOf))
            .toEqual(["BeforeTranslationSystemGroup", "RootSystemGroup", "RootSystemGroup", "RootSystemGroup", "RootSystemGroup"]);
        expect([...ENGINE_SYSTEM_CLASSES.keys()].filter(name => engineSystemGroupOf(name) === undefined)).toEqual([]);
        expect(engineSystemGroupOf("NoSuchSystem")).toBeUndefined();
    });
});
