import {describe, expect, test} from "../testing/harness";
import {registerBuiltinImageDecoders} from "../assets/image/builtinDecoders";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EaseCurve} from "../animation/easeCurve";
import {easeCurveFileJson, easeCurveFileText} from "../animation/easeCurveFile";
import {Ease} from "../animation/easing";
import {LoopMode} from "../animation/loopMode";
import {TweenEnd} from "../animation/tweenEnd";
import {TweenPosition} from "../animation/tweenPosition";
import {TweenPositionCurve} from "../animation/tweenPositionCurve";
import {TweenRotation} from "../animation/tweenRotation";
import {TweenRotationCurve} from "../animation/tweenRotationCurve";
import {TweenScale} from "../animation/tweenScale";
import {TweenScaleCurve} from "../animation/tweenScaleCurve";
import {TweenSpriteOpacity} from "../animation/tweenSpriteOpacity";
import {TweenSpriteOpacityCurve} from "../animation/tweenSpriteOpacityCurve";
import {TweenSpriteTint} from "../animation/tweenSpriteTint";
import {TweenSpriteTintCurve} from "../animation/tweenSpriteTintCurve";
import {TweenUiImageOpacity} from "../animation/tweenUiImageOpacity";
import {TweenUiImageOpacityCurve} from "../animation/tweenUiImageOpacityCurve";
import {TweenUiImageTint} from "../animation/tweenUiImageTint";
import {TweenUiImageTintCurve} from "../animation/tweenUiImageTintCurve";
import {TweenUiOffset} from "../animation/tweenUiOffset";
import {TweenUiOffsetCurve} from "../animation/tweenUiOffsetCurve";
import {Component, World} from "../core";
import type {Entity} from "../core";
import {Vec, Vec2, Vec3, Vec4} from "../math/types/vec";
import {Quaternions} from "../math/quaternions";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {ActionInput} from "../network/actionInput";
import {Ghost} from "../network/ghost";
import {GhostOwner} from "../network/ghostOwner";
import {GhostTeleport} from "../network/ghostTeleport";
import {LagCompensated} from "../network/lagCompensated";
import {Children} from "../translation/children";
import {EulerAngles} from "../translation/eulerAngles";
import {InterpolatedTransform} from "../translation/interpolatedTransform";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {Camera} from "../rendering/camera";
import {RenderBounds} from "../rendering/renderBounds";
import {RenderBoundsOffset} from "../rendering/renderBoundsOffset";
import {TextSprite} from "../rendering/textSprite";
import {TextColor} from "../rendering/textColor";
import {Sprite} from "../rendering/2d/sprite";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SpritePatternColor, spritePatternImage} from "../rendering/2d/spritePattern";
import {FieldOfView} from "../rendering/3d/fieldOfView";
import {RenderMesh} from "../rendering/3d/renderMesh";
import {FaceCulling} from "../rendering/3d/faceCulling";
import {Mesh} from "../rendering/3d/mesh";
import {AmbientLight} from "../rendering/3d/lighting/ambientLight";
import {DirectionalLight} from "../rendering/3d/lighting/directionalLight";
import {PointLight} from "../rendering/3d/lighting/pointLight";
import {SpotLight} from "../rendering/3d/lighting/spotLight";
import {SphereAreaLight} from "../rendering/3d/lighting/sphereAreaLight";
import {TubeAreaLight} from "../rendering/3d/lighting/tubeAreaLight";
import {RectAreaLight} from "../rendering/3d/lighting/rectAreaLight";
import {HemisphereLight} from "../rendering/3d/lighting/hemisphereLight";
import {Lifetime} from "../motion/lifetime";
import {AngularVelocity} from "../motion/angularVelocity";
import {Velocity} from "../motion/velocity";
import {MovedByGameCode} from "../motion/externallyMoved";
import {SpriteAnimator} from "../animation/spriteAnimator";
import {TextSpriteAnimator} from "../animation/textSpriteAnimator";
import {AABBCollider} from "../physics/aabbCollider";
import {BoxCollider} from "../physics/boxCollider";
import {CapsuleCollider} from "../physics/capsuleCollider";
import {PhysicsBody} from "../physics/physicsBody";
import {Sleeping} from "../physics/sleeping";
import {SphereCollider} from "../physics/sphereCollider";
import {Trigger} from "../physics/trigger";
import {PanCamera} from "../cameraControllers/2d/panCamera";
import {FlyCamera} from "../cameraControllers/3d/flyCamera";
import {UiBlocksGameInput} from "../ui/input/uiBlocksGameInput";
import {UiBox} from "../ui/node/uiBox";
import {UiButton} from "../ui/controls/uiButton";
import {UiFocusable} from "../ui/input/uiFocusable";
import {UiFocusScope} from "../ui/input/uiFocusScope";
import {UiInteractable} from "../ui/input/uiInteractable";
import {UiLayout} from "../ui/node/uiLayout";
import {UiMenu} from "../ui/menu/uiMenu";
import {UiMenuBar} from "../ui/menu/uiMenuBar";
import {UiDock} from "../ui/dock/uiDock";
import {UiSplit} from "../ui/dock/uiSplit";
import {UiTabs} from "../ui/dock/uiTabs";
import {UiColorField} from "../ui/fields/uiColorField";
import {UiVectorField} from "../ui/fields/uiVectorField";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "../ui/fields/uiVectorFieldPart";
import {UiOffset} from "../ui/node/uiOffset";
import {UiScale} from "../ui/node/uiScale";
import {UiScroll} from "../ui/node/uiScroll";
import {UiShortcut} from "../ui/input/uiShortcut";
import {UiSize} from "../ui/node/uiSize";
import {UiSortOrder} from "../ui/node/uiSortOrder";
import {UiText} from "../ui/node/uiText";
import {UiImage} from "../ui/node/uiImage";
import {UiWorldView} from "../ui/node/uiWorldView";
import {UiTextField} from "../ui/textField/uiTextField";
import {AudioClip} from "../audio/audioClip";
import {AudioListener} from "../audio/audioListener";
import {AudioOneShot} from "../audio/audioOneShot";
import {AudioSource} from "../audio/audioSource";
import {UiToggle} from "../ui/controls/uiToggle";
import {UiSlider} from "../ui/controls/uiSlider";
import {UiNumberField} from "../ui/fields/uiNumberField";
import {UiDropdown} from "../ui/dropdown/uiDropdown";
import {UiPopup} from "../ui/popup/uiPopup";
import {UiModal} from "../ui/popup/uiModal";
import {UiTooltip} from "../ui/popup/uiTooltip";
import {UiHitTest} from "../ui/input/uiHitTest";
import {UiList} from "../ui/list/uiList";
import {UiListRow} from "../ui/list/uiListRow";
import {UiTreeView} from "../ui/list/uiTreeView";
import {UiDraggable} from "../ui/input/uiDraggable";
import {UiDropTarget} from "../ui/input/uiDropTarget";
import {UiListSpacer} from "../ui/list/uiListSpacer";
import {UiFoldout} from "../ui/foldout/uiFoldout";
import {UI_FOLDOUT_PART_ROLES, UiFoldoutPart} from "../ui/foldout/uiFoldoutPart";
import {UiFoldoutState} from "../ui/foldout/uiFoldoutState";
import {pickerItem, UiPicker} from "../ui/picker/uiPicker";
import {UiGrid} from "../ui/grid/uiGrid";
import {UiTextArea} from "../ui/textArea/uiTextArea";
import {UiLines} from "../ui/lines/uiLines";
import {encodePpm} from "../assets/image/ppm";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {PrefabInstance} from "./prefabInstance";
import {SceneInstance} from "./sceneInstance";
import {platformSceneAssetLoader} from "./sceneAssets";
import {sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneAssetLoader} from "./sceneAssets";
import {MESH_ASSET_TYPE_NAME} from "./fieldSchema";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneDocument, SceneFieldValues, SceneJsonValue} from "./sceneDocument";
import {serializeEntities, serializeWorld} from "./sceneSerialization";
import {deserializeInto} from "./sceneDeserialization";
import {applySceneInPlace} from "./sceneInPlaceApply";

const LAMP_PATTERN_ROWS = ["#.", ".#"];
const LAMP_PATTERN_RGB = 0x4FA3F7;
const MESH_PATH = "models/tri.obj";
const SPRITE_PATH = "sprites/dot.ppm";
const CURVE_PATH = "curves/hop.curve.json";
const HOP_CURVE_KEYS = [{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 0.5, value: 1, inTangent: 0, outTangent: 0}, {time: 1, value: 0, inTangent: -2, outTangent: 0}];
const SETTLE_CURVE_KEYS = [{time: 0, value: 0, inTangent: 0, outTangent: 1.5}, {time: 0.7, value: 1.1, inTangent: 0.25, outTangent: -0.5}, {time: 1, value: 1, inTangent: 0, outTangent: 0}];
const TRIANGLE_OBJ = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";
const SOUND_PATH = "sounds/beep.wav";
const SOUND_BYTES = new Uint8Array([82, 73, 70, 70]);
const FILLER_ENTITIES = 5;
const SAVED_GHOST_OWNER = 3;
const SETTLE_STEPS = 3;
const MATRIX_DIGITS = 4;
const IMPLIED_TYPE_NAMES = ["ParentTransform", "Children", "WorldSpaceRenderBounds", "ScreenSize", "UiRect", "UiState"];
const UNSUPPORTED_VERSION = SCENE_DOCUMENT_VERSION + 1;
const INTERPOLATION_OFF = false;
const MISSING_SCENE_ID = 42;
const INLINE_RGBA = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 8, 7, 255]);
const INLINE_SIZE = 2;
const MATRIX_COLUMN_STRIDE = 4;
const TRANSLATION_COLUMN = 12;
const ENABLED = true;
const DISABLED = false;
const PREFAB_PATH = "prefabs/label.prefab.json";
const SCENE_INSTANCE_ID = 3;
const SCENE_INSTANCE_PATH = "scenes/lights.scene.json";
const EMPTY_LOAD_REPORT = {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: [], droppedComponents: [], changedSchemas: []};

class GameTag extends Component {
    public score = 3;
}

interface EveryComponentWorld {
    readonly root: Entity;
    readonly child: Entity;
    readonly meshHolder: Entity;
    readonly moon: Entity;
    readonly label: Entity;
    readonly sun: Entity;
    readonly asleep: Entity;
}

function memoryPlatform(): MemoryPlatform {
    return new MemoryPlatform({files: {
        [MESH_PATH]: TRIANGLE_OBJ,
        [SPRITE_PATH]: encodePpm(1, 1, new Uint8Array([10, 20, 30, 255])),
        [SOUND_PATH]: SOUND_BYTES,
        [CURVE_PATH]: easeCurveFileText(easeCurveFileJson(new EaseCurve(HOP_CURVE_KEYS))),
    }});
}

function newWorld(platform: MemoryPlatform): World {
    const world = new World({platform});
    world.getOrCreateSystem(TranslationSystemGroup);
    world.getOrCreateSystem(LocalToWorldSystem);
    return world;
}

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function buildEveryComponentWorld(world: World, platform: MemoryPlatform): EveryComponentWorld {
    const em = world.entityManager;

    const camera = new Camera();
    camera.nearPlaneDistance = 0.5;
    camera.farPlaneDistance = 250;
    const fieldOfView = new FieldOfView();
    fieldOfView.radians = 1.1;
    const offset = new RenderBoundsOffset();
    offset.x = 1;
    offset.y = 2;
    offset.z = 3;
    const rootRotation = new LocalRotation();
    rootRotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(0.1, 0.2, 0.3));
    const panCamera = new PanCamera();
    panCamera.stepXUnits = 2;
    panCamera.stepYUnits = 0.5;
    const flyCamera = new FlyCamera();
    flyCamera.yawRad = 0.4;
    flyCamera.pitchRad = -0.2;
    flyCamera.moveStepUnits = 0.25;
    flyCamera.minFovDegrees = 20;
    const root = em.createEntity("root", [
        new LocalPosition(10, -2, 3), rootRotation, new LocalScale(2, 3, 4), new LocalToWorld(), camera, fieldOfView, offset, panCamera, flyCamera,
        new PhysicsBody(), new SphereCollider(1.25), new Sleeping(),
    ]);
    const tweenPosition = new TweenPosition();
    Vec.copy(tweenPosition.to, Vec3.alloc(4, 5, 6));
    tweenPosition.ease = Ease.BackOut;
    tweenPosition.loop = LoopMode.PingPong;
    tweenPosition.elapsedMs = 120;
    const tweenScale = new TweenScale();
    tweenScale.fromCurrent = false;
    Vec.copy(tweenScale.from, Vec3.alloc(0.5, 0.5, 0.5));
    tweenScale.delayMs = 250;
    tweenScale.speed = 2;
    tweenScale.onComplete = TweenEnd.Keep;
    tweenScale.ease = Ease.Curve;
    const tweenRotation = new TweenRotation();
    Vec.copy(tweenRotation.to, Quaternions.eulerToQuat(Vec3.alloc(0, 0, 0.5)));
    tweenRotation.durationMs = 800;
    tweenRotation.onComplete = TweenEnd.DestroyEntity;
    tweenRotation.finished = true;
    const tweenSpriteTint = new TweenSpriteTint();
    tweenSpriteTint.fromCurrent = false;
    tweenSpriteTint.from = 0x102030;
    tweenSpriteTint.to = 0xFFB7CE;
    tweenSpriteTint.ease = Ease.SineInOut;
    tweenSpriteTint.elapsedMs = 40;
    const tweenSpriteOpacity = new TweenSpriteOpacity();
    tweenSpriteOpacity.to = 0.25;
    tweenSpriteOpacity.loop = LoopMode.Loop;
    tweenSpriteOpacity.durationMs = 600;
    tweenSpriteOpacity.onComplete = TweenEnd.Keep;
    const tweenUiOffset = new TweenUiOffset();
    tweenUiOffset.fromCurrent = false;
    Vec.copy(tweenUiOffset.from, Vec2.alloc(-3, 1.5));
    Vec.copy(tweenUiOffset.to, Vec2.alloc(12, -6));
    tweenUiOffset.ease = Ease.Curve;
    tweenUiOffset.loop = LoopMode.PingPong;
    const tweenUiImageOpacity = new TweenUiImageOpacity();
    tweenUiImageOpacity.from = 0.75;
    tweenUiImageOpacity.to = 0.125;
    tweenUiImageOpacity.delayMs = 300;
    tweenUiImageOpacity.onComplete = TweenEnd.DestroyEntity;
    const tweenUiImageTint = new TweenUiImageTint();
    tweenUiImageTint.to = 0x3366CC;
    tweenUiImageTint.ease = Ease.QuadInOut;
    tweenUiImageTint.speed = 0.5;
    tweenUiImageTint.finished = true;
    const settle = new EaseCurve(SETTLE_CURVE_KEYS);
    em.addComponents(root, [
        tweenPosition, tweenScale, tweenRotation, tweenSpriteTint, tweenSpriteOpacity,
        new TweenPositionCurve(new EaseCurve(HOP_CURVE_KEYS, CURVE_PATH)), new TweenScaleCurve(settle), new TweenRotationCurve(settle),
        new TweenSpriteTintCurve(new EaseCurve([{time: 0.25, value: 0.5, inTangent: 0, outTangent: 0}])), new TweenSpriteOpacityCurve(),
        tweenUiOffset, tweenUiImageOpacity, tweenUiImageTint,
        new TweenUiOffsetCurve(new EaseCurve([{time: 0, value: 0, inTangent: 0, outTangent: 3}, {time: 1, value: 1, inTangent: 0.5, outTangent: 0}])), new TweenUiImageOpacityCurve(settle), new TweenUiImageTintCurve(),
    ]);

    const sprite = new Sprite(SpriteImage.fromPixels(INLINE_SIZE, INLINE_SIZE, INLINE_RGBA), 0x123456);
    sprite.opacity = 0.5;
    const child = em.createEntity("child", [new LocalPosition(1, 2, 3), new LocalToWorld(), new Parent(root), sprite, new RenderBounds()]);

    const renderMesh = new RenderMesh(Mesh.fromFile(MESH_PATH, platform), 0x00FF7F);
    renderMesh.faceCulling = FaceCulling.None;
    renderMesh.castsShadows = false;
    const meshHolder = em.createEntity("meshHolder", [renderMesh, new LocalPosition(0, 0, 5), new LocalToWorld(), new InterpolatedTransform(INTERPOLATION_OFF), new BoxCollider(0.5, 1, 1.5), new Trigger()]);
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = 1.5;
    velocity.yUnitsPerSecond = -2;
    velocity.zUnitsPerSecond = 0.25;
    const lifetime = new Lifetime();
    lifetime.durationMs = 900;
    lifetime.remainingMs = 400;
    const spin = new AngularVelocity();
    spin.xRadiansPerSecond = 0.5;
    spin.yRadiansPerSecond = -1;
    spin.zRadiansPerSecond = 2;
    const animator = new SpriteAnimator(undefined, "glow");
    animator.speed = -0.5;
    animator.playing = false;
    animator.timeMs = 40;
    const moon = em.createEntity("moon", [
        new LocalPosition(0, 1, 0), new LocalToWorld(), new Parent(meshHolder), new Sprite(SpriteImage.fromFile(SPRITE_PATH, platform)), velocity, lifetime, spin, animator, new MovedByGameCode(),
    ]);

    const text = new TextSprite();
    text.image = ["hi", "there"];
    text.transparentChar = "#";
    text.foreground = TextColor.BRIGHT_RED;
    text.background = TextColor.rgb(1, 2, 3);
    const textAnimator = new TextSpriteAnimator(undefined, "wave");
    textAnimator.speed = 2;
    textAnimator.playing = false;
    textAnimator.timeMs = 75;
    const label = em.createEntity("label", [text, new PrefabInstance(PREFAB_PATH, ["/TextSprite.image"]), textAnimator]);

    const sunRotation = new LocalRotation();
    sunRotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(0.7, -0.6, 0));
    const sunAngles = new EulerAngles();
    sunAngles.radians = Vec3.alloc(0.7, -0.6, 0);
    const sun = em.createEntity("sun", [new DirectionalLight(0xFFF4E0, 0.9), new LocalPosition(), sunRotation, new LocalToWorld(), sunAngles, new HemisphereLight(0x9EC8FF, 0x5A4030, 0.4),
        new CapsuleCollider(0.25, 0.75)]);
    const lampSprite = new Sprite(spritePatternImage(LAMP_PATTERN_ROWS, [new SpritePatternColor("#", LAMP_PATTERN_RGB)]));
    const beep = new AudioClip(SOUND_PATH, SOUND_BYTES);
    const hum = Object.assign(new AudioSource(), {
        clip: beep, volume: 0.5, pitch: 1.5, loop: true, playOnEnable: false, bus: "music", spatial: true, minDistanceUnits: 2, maxDistanceUnits: 40,
    });
    const click = Object.assign(new AudioOneShot(), {clip: beep, volume: 0.25, pitch: 0.5, bus: "sfx", spatial: true, minDistanceUnits: 3, maxDistanceUnits: 30});
    const ears = Object.assign(new AudioListener(), {ignoreZ: true});
    em.createEntity("lamp", [hum, click, ears,
        new PointLight(14, 0x4FA3F7, 1.2), new LocalPosition(3, 2, -4), new LocalToWorld(), lampSprite, new AABBCollider(1, 2, 3),
        new SpotLight(12, 0.25, 0.5, 0xFFD9A0, 2), new SphereAreaLight(8, 0.5, 0xFF8040, 1.5), new TubeAreaLight(9, 4, 0.125, 0x60D0FF, 1.25), new RectAreaLight(7, 3, 1.5, 0xF0F0FF, 0.75),
    ]);
    em.createEntity("ambient", [new AmbientLight(0x101010, 0.3), new SceneInstance(SCENE_INSTANCE_ID, SCENE_INSTANCE_PATH)]);

    const uiScale = new UiScale();
    uiScale.scale = 1.5;
    const uiSortOrder = new UiSortOrder();
    uiSortOrder.order = 2;
    const uiLayout = new UiLayout();
    uiLayout.direction = "row";
    uiLayout.paddingLeft = 1;
    uiLayout.gap = 2;
    uiLayout.justify = "spaceBetween";
    uiLayout.align = "center";
    uiLayout.clip = true;
    const uiSize = new UiSize();
    uiSize.widthMode = "fill";
    uiSize.width = 2;
    uiSize.maxHeight = 9;
    const uiOffset = new UiOffset();
    uiOffset.x = 3;
    uiOffset.anchorX = 1;
    const uiText = new UiText();
    uiText.text = "Play\nQuit";
    uiText.foreground = TextColor.BRIGHT_RED;
    uiText.wrap = "word";
    uiText.overflow = "ellipsis";
    uiText.alignX = "center";
    uiText.background = TextColor.rgb(4, 5, 6);
    const uiImage = new UiImage();
    uiImage.image = spritePatternImage(LAMP_PATTERN_ROWS, [new SpritePatternColor("#", LAMP_PATTERN_RGB)]);
    uiImage.tint = 0x00FFCC;
    uiImage.opacity = 0.75;
    const uiScroll = new UiScroll();
    uiScroll.scrollY = 4;
    uiScroll.horizontalScrollEnabled = true;
    const uiBox = new UiBox();
    uiBox.background = TextColor.BLUE;
    uiBox.border = "double";
    uiBox.borderColor = TextColor.BRIGHT_WHITE;
    uiBox.hoveredBackground = TextColor.CYAN;
    uiBox.pressedBackground = TextColor.rgb(10, 20, 30);
    uiBox.disabledBackground = TextColor.BRIGHT_BLACK;
    uiBox.focusedBackground = TextColor.MAGENTA;
    uiBox.focusedBorderColor = TextColor.BRIGHT_CYAN;
    uiBox.hoveredBorderColor = TextColor.YELLOW;
    uiBox.pressedBorderColor = TextColor.RED;
    uiBox.disabledBorderColor = TextColor.BLACK;
    uiBox.cornerRadius = 1;
    const uiButton = new UiButton();
    uiButton.foreground = TextColor.BRIGHT_YELLOW;
    uiButton.pressedBackground = TextColor.RED;
    uiButton.border = "thick";
    uiButton.cornerRadius = 2;
    uiButton.paddingX = 3;
    const uiInteractable = new UiInteractable();
    uiInteractable.click = false;
    uiInteractable.press = true;
    uiInteractable.wheel = true;
    uiInteractable.drag = true;
    uiInteractable.keys = true;
    uiInteractable.disabled = true;
    const uiFocusable = new UiFocusable();
    uiFocusable.tabIndex = 3;
    uiFocusable.focusOnClick = false;
    const uiShortcut = new UiShortcut();
    uiShortcut.chord = "ctrl+s";
    uiShortcut.name = "save";
    const uiTextField = new UiTextField();
    uiTextField.text = "ACE";
    uiTextField.placeholder = "name";
    uiTextField.maxLength = 12;
    uiTextField.selectOnFocus = false;
    uiTextField.foreground = TextColor.YELLOW;
    uiTextField.placeholderColor = TextColor.CYAN;
    uiTextField.selectionBackground = TextColor.MAGENTA;
    uiTextField.caretColor = TextColor.BRIGHT_WHITE;
    const uiToggle = new UiToggle();
    uiToggle.on = true;
    uiToggle.look = "switch";
    uiToggle.onColor = TextColor.GREEN;
    uiToggle.offColor = TextColor.RED;
    const uiSlider = new UiSlider();
    uiSlider.value = 3;
    uiSlider.min = 1;
    uiSlider.max = 9;
    uiSlider.step = 2;
    uiSlider.decimals = 1;
    uiSlider.fillColor = TextColor.GREEN;
    uiSlider.trackColor = TextColor.BLUE;
    uiSlider.thumbColor = TextColor.WHITE;
    const uiNumberField = new UiNumberField();
    uiNumberField.value = 0.25;
    uiNumberField.min = -1;
    uiNumberField.max = 1;
    uiNumberField.step = 0.05;
    uiNumberField.decimals = 2;
    const uiDropdown = new UiDropdown();
    uiDropdown.options = ["low", "high"];
    uiDropdown.selected = 1;
    uiDropdown.indicatorColor = TextColor.CYAN;
    const uiPopup = new UiPopup();
    uiPopup.anchor = root;
    uiPopup.placement = "above";
    uiPopup.pointX = 4;
    uiPopup.pointY = 2.5;
    uiPopup.parentPopup = root;
    uiPopup.matchAnchorWidth = true;
    uiPopup.dismissOnOutsidePress = false;
    uiPopup.dismissOnEscape = false;
    const uiModal = new UiModal();
    uiModal.dismissOnEscape = false;
    uiModal.dismissOnBackdropPress = true;
    uiModal.backdrop = TextColor.BLUE;
    uiModal.background = TextColor.BLACK;
    uiModal.border = "double";
    uiModal.borderColor = TextColor.CYAN;
    uiModal.cornerRadius = 1;
    uiModal.paddingX = 2;
    uiModal.paddingY = 1;
    uiModal.gap = 3;
    const uiTooltip = new UiTooltip();
    uiTooltip.text = "opens the menu";
    uiTooltip.delaySeconds = 0.25;
    const uiHitTest = new UiHitTest();
    uiHitTest.mode = "never";
    const uiList = new UiList();
    uiList.rowCount = 12;
    uiList.rowHeight = 2;
    uiList.overscanRows = 1;
    uiList.selection = "multi";
    uiList.focusedSelectedRowBackground = TextColor.GREEN;
    const uiListRow = new UiListRow();
    uiListRow.list = root;
    const uiListSpacer = new UiListSpacer();
    uiListSpacer.list = root;
    const uiTreeView = new UiTreeView();
    uiTreeView.indentColumns = 3;
    uiTreeView.startCollapsed = true;
    uiTreeView.search = "lamp";
    uiTreeView.renamable = true;
    const uiDraggable = new UiDraggable();
    uiDraggable.kind = "lamp";
    uiDraggable.data = "lamp 7";
    const uiDropTarget = new UiDropTarget();
    uiDropTarget.accepts = ["lamp", "moon"];
    uiDropTarget.zones = "edges";
    const uiMenu = new UiMenu();
    uiMenu.owner = root;
    const uiVectorField = Object.assign(new UiVectorField(), {axes: 4, x: 1, y: -2, z: 3.5, w: 4, max: 10, step: 0.5, decimals: 1, labels: ["R", "G", "B", "A"], unit: "%"});
    const uiVectorFieldPart = Object.assign(new UiVectorFieldPart(), {field: root, axis: 2, role: UI_VECTOR_FIELD_PART_ROLES.unit});
    const uiColorField = Object.assign(new UiColorField(), {value: 0x3366CC});
    const uiSplit = Object.assign(new UiSplit(), {axis: "column", sizes: [1, 2.5], minimums: [3, 0]});
    const uiTabs = Object.assign(new UiTabs(), {titles: ["Hierarchy", "Inspector"], active: 1, closable: true});
    const uiFoldout = Object.assign(new UiFoldout(), {open: false, label: "Lamp", trailing: root});
    const uiFoldoutState = Object.assign(new UiFoldoutState(), {hiddenBody: [child]});
    const uiFoldoutPart = Object.assign(new UiFoldoutPart(), {foldout: root, role: UI_FOLDOUT_PART_ROLES.title});
    const uiPicker = Object.assign(new UiPicker(), {items: [pickerItem("Spot Light", "Lighting", "3D")], placeholder: "Find a light", chosen: 0});
    const uiGrid = Object.assign(new UiGrid(), {cellWidth: 14});
    em.createEntity("menu", [uiColorField, uiVectorField, uiVectorFieldPart,uiScale, uiSortOrder, new UiBlocksGameInput(), uiLayout, uiSize, uiOffset, uiText, uiImage, new UiWorldView(), new UiLines(), uiScroll, uiBox, uiButton, uiToggle, uiSlider, uiDropdown, uiPopup, uiModal, uiTooltip, uiHitTest, uiList, uiListRow, uiListSpacer, uiTreeView, uiDraggable, uiDropTarget, uiMenu, new UiMenuBar(), uiSplit, uiTabs, new UiDock(), uiFoldout, uiFoldoutState, uiFoldoutPart, uiPicker, uiGrid, uiInteractable, uiFocusable, new UiFocusScope(), uiShortcut, uiTextField, new UiTextArea(), uiNumberField]);

    const asleep = em.createEntity("asleep", [new LocalPosition(7, 7, 7), new Ghost(), new GhostOwner(SAVED_GHOST_OWNER), new GhostTeleport(), new LagCompensated(), new ActionInput()]);
    em.setEnabledState(asleep, DISABLED);
    return {root, child, meshHolder, moon, label, sun, asleep};
}

function recordIndexNamed(document: SceneDocument, name: string): number {
    const index = document.entities.findIndex(record => record.name === name);
    if (index < 0) throw new Error(`no record named ${name}`);
    return index;
}

function componentsNamed(document: SceneDocument, name: string): {[componentName: string]: SceneFieldValues} {
    return document.entities[recordIndexNamed(document, name)].components;
}

function withNamedReferences(document: SceneDocument): Record<string, {enabled: boolean, components: SceneJsonValue}> {
    const nameById = new Map(document.entities.map(record => [record.id, record.name]));
    const byName: Record<string, {enabled: boolean, components: SceneJsonValue}> = {};
    for (const record of document.entities) {
        const components = JSON.parse(JSON.stringify(record.components)) as {[name: string]: SceneFieldValues};
        const parent = components.Parent;
        if (parent !== undefined && typeof parent.entity === "number") parent.entity = nameById.get(parent.entity) ?? null;
        byName[record.name!] = {enabled: record.enabled, components};
    }
    return byName;
}

function stepTimes(world: World, steps: number): void {
    for (let i = 0; i < steps; i++) world.step();
}

function matrixOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.matrix);
}

registerBuiltinImageDecoders();

describe("scene serialization", () => {
    test("every registered engine component round-trips through JSON into another world's handles", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const source = newWorld(platform);
        const built = buildEveryComponentWorld(source, platform);
        stepTimes(source, SETTLE_STEPS);
        const saved = serializeWorld(source, registry);
        expect(saved.report).toEqual({skippedComponentTypes: [], danglingEntityRefs: [], unsavedAssets: []});
        expect(saved.document.entities.map(record => record.name)).toEqual(["root", "child", "meshHolder", "moon", "label", "sun", "lamp", "ambient", "menu", "asleep"]);

        const usedNames = new Set(saved.document.entities.flatMap(record => Object.keys(record.components)));
        const savedTypeNames = registry.schemas.filter(schema => schema.persistence !== "implied").map(schema => schema.name);
        expect(savedTypeNames.filter(name => !usedNames.has(name))).toEqual([]);

        const target = newWorld(platform);
        const fillers: Entity[] = [];
        for (let i = 0; i < FILLER_ENTITIES; i++) fillers.push(target.entityManager.createEntity("filler", [new LocalPosition(i, i, i)]));
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)), {assets: platformSceneAssetLoader(platform)});
        expect(loaded.report).toEqual(EMPTY_LOAD_REPORT);
        for (const filler of fillers) target.entityManager.destroyEntity(filler);

        expect(loaded.entities.filter(entity => saved.entities.includes(entity))).toEqual([]);
        const rootIndex = recordIndexNamed(saved.document, "root");
        const childIndex = recordIndexNamed(saved.document, "child");
        expect(saved.entities[rootIndex]).toBe(built.root);
        const loadedParent = target.entityManager.getComponent<Parent>(loaded.entities[childIndex], Parent)!;
        expect(loadedParent.entity).toBe(loaded.entities[rootIndex]);

        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });

    test("equal inline sprite patterns decode once per load, every sprite holding one shares that image, and each saves back inline", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const lamp: SceneJsonValue = {rows: LAMP_PATTERN_ROWS, palette: [{char: "#", rgb: "#4fa3f7"}]};
        const dot: SceneJsonValue = {rows: ["#"], palette: [{char: "#", rgb: "#4fa3f7"}]};
        const sprite = (id: number, image: SceneJsonValue) => ({id, name: `sprite${id}`, enabled: ENABLED, components: {Sprite: {image, tint: "#ffffff", opacity: 1}}});
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [sprite(1, lamp), sprite(2, lamp), sprite(3, dot)]});
        const world = newWorld(platform);
        const loaded = deserializeInto(world, registry, document, {assets: platformSceneAssetLoader(platform)});
        const imageOf = (index: number) => world.entityManager.getComponent<Sprite>(loaded.entities[index], Sprite)!.image;
        expect(imageOf(0)?.pattern?.rows).toEqual(LAMP_PATTERN_ROWS);
        expect(imageOf(1)).toBe(imageOf(0));
        expect(imageOf(2)).not.toBe(imageOf(0));
        expect(serializeWorld(world, registry).document.entities.map(record => record.components.Sprite.image)).toEqual([lamp, lamp, dot]);
    });

    test("a UiImage reads and writes its image in the same inline pattern format as a Sprite", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const cross: SceneJsonValue = {rows: [" # ", "###", " # "], palette: [{char: "#", rgb: "#ffffff"}]};
        const fields = {image: cross, tint: "#00ffcc", opacity: 1};
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: 1, name: "spriteCross", enabled: ENABLED, components: {Sprite: fields}},
            {id: 2, name: "uiCross", enabled: ENABLED, components: {UiImage: fields}},
        ]});
        const world = newWorld(platform);
        const loaded = deserializeInto(world, registry, document, {assets: platformSceneAssetLoader(platform)});
        const sprite = world.entityManager.getComponent<Sprite>(loaded.entities[0], Sprite)!;
        const image = world.entityManager.getComponent<UiImage>(loaded.entities[1], UiImage)!;
        expect(image.image).toBe(sprite.image);
        expect(image.tint).toBe(sprite.tint);
        const records = serializeWorld(world, registry).document.entities;
        expect(records[1].components.UiImage).toEqual({...records[0].components.Sprite, fit: "natural"});
    });

    test("F32 values survive the archetype move a parent makes when its child arrives, and the child's LocalToWorld follows it", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const source = newWorld(platform);
        buildEveryComponentWorld(source, platform);
        const saved = serializeWorld(source, registry);
        const target = newWorld(platform);
        const loaded = deserializeInto(target, registry, saved.document, {assets: platformSceneAssetLoader(platform)});
        const em = target.entityManager;
        const root = loaded.entities[recordIndexNamed(saved.document, "root")];
        const child = loaded.entities[recordIndexNamed(saved.document, "child")];

        expect(em.hasComponent(root, Children)).toBe(true);
        expect(Vec.toArray(em.getComponent<LocalPosition>(root, LocalPosition)!.xyz)).toEqual([10, -2, 3]);
        expect(Vec.toArray(em.getComponent<LocalScale>(root, LocalScale)!.xyz)).toEqual([2, 3, 4]);
        const expectedRotation = Quaternions.eulerToQuat(Vec3.alloc(0.1, 0.2, 0.3));
        expect(Vec.toArray(em.getComponent<LocalRotation>(root, LocalRotation)!.xyzw)).toEqual(Vec.toArray(expectedRotation));

        target.step();
        const rootMatrix = matrixOf(target, root);
        const childMatrix = matrixOf(target, child);
        const local = [1, 2, 3];
        expect(rootMatrix[TRANSLATION_COLUMN]).toBeCloseTo(10, MATRIX_DIGITS);
        for (let axis = 0; axis < 3; axis++) {
            let expected = rootMatrix[TRANSLATION_COLUMN + axis];
            for (let column = 0; column < 3; column++) expected += rootMatrix[column * MATRIX_COLUMN_STRIDE + axis] * local[column];
            expect(childMatrix[TRANSLATION_COLUMN + axis]).toBeCloseTo(expected, MATRIX_DIGITS);
        }
        stepTimes(source, SETTLE_STEPS);
        expect(childMatrix.every((value, i) => Math.abs(value - matrixOf(source, saved.entities[recordIndexNamed(saved.document, "child")])[i]) < 1e-4)).toBe(true);
    });

    test("disabled entities stay disabled", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const source = newWorld(platform);
        buildEveryComponentWorld(source, platform);
        const saved = serializeWorld(source, registry);
        const asleepIndex = recordIndexNamed(saved.document, "asleep");
        expect(saved.document.entities[asleepIndex].enabled).toBe(false);
        expect(saved.document.entities.filter(record => !record.enabled).length).toBe(1);
        const target = newWorld(platform);
        const loaded = deserializeInto(target, registry, saved.document, {assets: platformSceneAssetLoader(platform)});
        expect(target.entityManager.isEnabled(loaded.entities[asleepIndex])).toBe(false);
        expect(target.entityManager.isEnabled(loaded.entities[recordIndexNamed(saved.document, "root")])).toBe(true);
        expect(target.enabledEntityCount).toBe(saved.document.entities.length - 1);
    });

    test("implied types are never emitted and presenceOnly types are emitted as {}", () => {
        const platform = memoryPlatform();
        const source = newWorld(platform);
        buildEveryComponentWorld(source, platform);
        stepTimes(source, SETTLE_STEPS);
        const em = source.entityManager;
        const saved = serializeWorld(source, engineRegistry());
        const root = saved.entities[recordIndexNamed(saved.document, "root")];
        expect(em.hasComponent(root, Children)).toBe(true);
        for (const record of saved.document.entities) {
            expect(Object.keys(record.components).filter(name => IMPLIED_TYPE_NAMES.includes(name))).toEqual([]);
        }
        const child = componentsNamed(saved.document, "child");
        expect(child.LocalToWorld).toEqual({});
        expect(child.RenderBounds).toEqual({});
        expect(Object.keys(child)).toEqual(["LocalPosition", "Parent", "Sprite", "LocalToWorld", "RenderBounds"]);
    });

    test("a RenderMesh saved before castsShadows existed loads casting shadows and saves the field back", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: 1, name: "model", enabled: ENABLED, components: {RenderMesh: {mesh: {path: MESH_PATH}, color: "#ffffff", faceCulling: "BackFaces"}}},
        ]});
        const world = newWorld(platform);
        const loaded = deserializeInto(world, registry, document, {assets: platformSceneAssetLoader(platform)});
        expect(world.entityManager.getComponent<RenderMesh>(loaded.entities[0], RenderMesh)!.castsShadows).toBe(true);
        expect(componentsNamed(serializeWorld(world, registry).document, "model").RenderMesh.castsShadows).toBe(true);
    });

    test("sprite images are saved inline unless they came from a file; meshes are saved by path", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const source = newWorld(platform);
        buildEveryComponentWorld(source, platform);
        const saved = serializeWorld(source, registry);
        const inline = componentsNamed(saved.document, "child").Sprite;
        expect(inline).toEqual({image: {width: INLINE_SIZE, height: INLINE_SIZE, rgbaBase64: "/wAA/wD/AIAAAP8ACQgH/w=="}, tint: "#123456", opacity: 0.5});
        expect(componentsNamed(saved.document, "moon").Sprite.image).toEqual({path: SPRITE_PATH});
        expect(componentsNamed(saved.document, "meshHolder").RenderMesh).toEqual({mesh: {path: MESH_PATH}, color: "#00ff7f", faceCulling: "None", castsShadows: false});
        expect(componentsNamed(saved.document, "root").TweenPositionCurve).toEqual({curve: {path: CURVE_PATH}});
        expect(componentsNamed(saved.document, "root").TweenScaleCurve).toEqual({curve: {keys: SETTLE_CURVE_KEYS}});
        expect(sceneAssetPaths(saved.document, registry)).toEqual([{kind: "easeCurve", path: CURVE_PATH}, {kind: "mesh", path: MESH_PATH}, {kind: "spriteImage", path: SPRITE_PATH}, {kind: "audioClip", path: SOUND_PATH}]);

        const target = newWorld(platform);
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)), {assets: platformSceneAssetLoader(platform)});
        const em = target.entityManager;
        const image = em.getComponent<Sprite>(loaded.entities[recordIndexNamed(saved.document, "child")], Sprite)!.image!;
        expect(image.sourcePath).toBeUndefined();
        expect(Array.from(image.rgba)).toEqual(Array.from(INLINE_RGBA));
        const loadedRenderMesh = em.getComponent<RenderMesh>(loaded.entities[recordIndexNamed(saved.document, "meshHolder")], RenderMesh)!;
        expect(loadedRenderMesh.castsShadows).toBe(false);
        const mesh = loadedRenderMesh.mesh!;
        expect(mesh.sourcePath).toBe(MESH_PATH);
        expect(mesh.triangleCount).toBe(1);
        expect(em.getComponent<Sprite>(loaded.entities[recordIndexNamed(saved.document, "moon")], Sprite)!.image!.sourcePath).toBe(SPRITE_PATH);
        const rootEntity = loaded.entities[recordIndexNamed(saved.document, "root")];
        const fileCurve = em.getComponent<TweenPositionCurve>(rootEntity, TweenPositionCurve)!.curve!;
        expect([fileCurve.sourcePath, fileCurve.keys]).toEqual([CURVE_PATH, HOP_CURVE_KEYS]);
        expect(em.getComponent<TweenScaleCurve>(rootEntity, TweenScaleCurve)!.curve!.sourcePath).toBeUndefined();
    });

    test("a mesh without a source path is reported unsaved", () => {
        const world = newWorld(memoryPlatform());
        world.entityManager.createEntity("generated", [new RenderMesh(Mesh.parseObj(TRIANGLE_OBJ))]);
        const saved = serializeWorld(world, engineRegistry());
        expect(saved.document.entities[0].components.RenderMesh.mesh).toBe(null);
        expect(saved.report.unsavedAssets).toEqual(["entities[0].components.RenderMesh.mesh"]);
    });

    test("a reference to a destroyed entity saves as null, is reported, and drops the Parent it would need on load", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const world = newWorld(platform);
        const em = world.entityManager;
        const parent = em.createEntity("parent", [new LocalPosition(), new LocalToWorld()]);
        em.createEntity("orphan", [new LocalPosition(), new LocalToWorld(), new Parent(parent)]);
        em.destroyEntity(parent);
        const saved = serializeWorld(world, registry);
        expect(saved.document.entities.map(record => record.name)).toEqual(["orphan"]);
        expect(saved.document.entities[0].components.Parent).toEqual({entity: null});
        expect(saved.report.danglingEntityRefs).toEqual(["entities[0].components.Parent.entity"]);

        const target = newWorld(platform);
        const loaded = deserializeInto(target, registry, saved.document);
        expect(loaded.report.droppedComponents).toEqual(["entities[0].components.Parent"]);
        expect(target.entityManager.hasComponent(loaded.entities[0], Parent)).toBe(false);
        expect(target.entityManager.hasComponent(loaded.entities[0], LocalPosition)).toBe(true);
    });

    test("a reference to an id the document lacks loads as dangling", () => {
        const document = parseSceneDocument({
            format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "lost", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3]}, Parent: {entity: MISSING_SCENE_ID}}},
            ],
        });
        const world = newWorld(memoryPlatform());
        const loaded = deserializeInto(world, engineRegistry(), document);
        expect(loaded.report.danglingEntityRefs).toEqual(["entities[0].components.Parent.entity"]);
        expect(loaded.report.droppedComponents).toEqual(["entities[0].components.Parent"]);
        expect(world.entityManager.hasComponent(loaded.entities[0], Parent)).toBe(false);
    });

    test("unregistered component types are skipped and reported on save", () => {
        const world = newWorld(memoryPlatform());
        const em = world.entityManager;
        em.createEntity("tagged", [new LocalPosition(1, 1, 1), new GameTag()]);
        em.createEntity("alsoTagged", [new GameTag()]);
        em.createEntity();
        const saved = serializeWorld(world, engineRegistry());
        expect(saved.document.entities).toEqual([
            {id: 1, name: "tagged", enabled: true, components: {LocalPosition: {xyz: [1, 1, 1]}}},
            {id: 2, name: "alsoTagged", enabled: true, components: {}},
            {id: 3, name: null, enabled: true, components: {}},
        ]);
        expect(saved.report.skippedComponentTypes).toEqual([{typeName: "GameTag", entityCount: 2}]);
    });

    test("unknown component types throw before touching the world, or are skipped and reported", () => {
        const document = parseSceneDocument(JSON.stringify({
            format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "first", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3]}}},
                {id: 2, name: "second", enabled: true, components: {Mystery: {power: 9}, LocalScale: {xyz: [2, 2, 2]}}},
            ],
        }));
        const registry = engineRegistry();
        const strict = newWorld(memoryPlatform());
        expect(() => deserializeInto(strict, registry, document)).toThrow(`entities[1].components.Mystery: the component type "Mystery" is not registered`);
        expect(strict.enabledEntityCount).toBe(0);

        const lenient = newWorld(memoryPlatform());
        const loaded = deserializeInto(lenient, registry, document, {unknownComponentTypes: "skip"});
        expect(loaded.report.skippedComponentTypes).toEqual([{typeName: "Mystery", entityCount: 1}]);
        expect(Vec.toArray(lenient.entityManager.getComponent<LocalScale>(loaded.entities[1], LocalScale)!.xyz)).toEqual([2, 2, 2]);
    });

    test("another backend's types are skipped silently under the throwing policy; an unknown type names the keep list as the fix", () => {
        const document = parseSceneDocument(JSON.stringify({
            format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "camera", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3]}, CellAspectRatio: {}}},
            ],
        }));
        const registry = engineRegistry();
        registry.registerOtherBackendTypeNames(["CellAspectRatio"]);
        const world = newWorld(memoryPlatform());
        const loaded = deserializeInto(world, registry, document);
        expect(loaded.report.skippedComponentTypes).toEqual([]);
        expect(Vec.toArray(world.entityManager.getComponent<LocalPosition>(loaded.entities[0], LocalPosition)!.xyz)).toEqual([1, 2, 3]);
        expect(() => deserializeInto(newWorld(memoryPlatform()), engineRegistry(), document))
            .toThrow(`the component type "CellAspectRatio" is not registered: register its schema, or, if only code names it, add "CellAspectRatio" to "keep" in jsengine.project.json`);
    });

    test("bad field values and unknown fields throw naming the path, before touching the world", () => {
        const registry = engineRegistry();
        const world = newWorld(memoryPlatform());
        const badValue = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: 1, name: "a", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3]}}},
            {id: 2, name: "b", enabled: true, components: {Camera: {nearPlaneDistance: "near"}}},
        ]});
        expect(() => deserializeInto(world, registry, badValue)).toThrow("Scene field entities[1].components.Camera.nearPlaneDistance: expected a number");
        const unknownField = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            {id: 1, name: "a", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3], w: 1}}},
        ]});
        expect(() => deserializeInto(world, registry, unknownField)).toThrow(`entities[0].components.LocalPosition: LocalPosition has no field "w"`);
        expect(world.enabledEntityCount).toBe(0);
    });

    test("parseSceneDocument rejects newer versions and malformed documents", () => {
        expect(() => parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: UNSUPPORTED_VERSION, entities: []}))
            .toThrow(`version ${UNSUPPORTED_VERSION} is newer than the supported version ${SCENE_DOCUMENT_VERSION}`);
        expect(() => parseSceneDocument({format: "other", version: SCENE_DOCUMENT_VERSION, entities: []})).toThrow(`format must be "jsengine-scene"`);
        expect(() => parseSceneDocument(JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1}, {id: 1}]})))
            .toThrow("entities[1].id 1 repeats the id of entities[0]");
        expect(() => parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 0}]})).toThrow("entities[0].id must be a whole number >= 1");
        expect(parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 4}]}).entities)
            .toEqual([{id: 4, name: null, enabled: true, components: {}}]);
    });

    test("applySceneInPlace restores values, re-adds removed components, destroys extra entities and recreates destroyed ones", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const world = newWorld(platform);
        const built = buildEveryComponentWorld(world, platform);
        stepTimes(world, SETTLE_STEPS);
        const snapshot = serializeWorld(world, registry);
        const em = world.entityManager;

        em.getComponent<LocalPosition>(built.root, LocalPosition)!.xyz = Vec3.alloc(0, 0, 0);
        em.getComponent<TextSprite>(built.label, TextSprite)!.image = ["changed"];
        em.getComponent<LocalRotation>(built.sun, LocalRotation)!.xyzw = Vec4.alloc(0, 0, 0, 1);
        em.removeComponent(built.child, Sprite);
        em.addComponent(built.child, new GameTag());
        em.addComponent(built.label, new LocalPosition(4, 4, 4));
        const bullet = em.createEntity("bullet", [new LocalPosition(), new LocalToWorld(), new Parent(built.root)]);
        em.setEnabledState(built.asleep, ENABLED);
        em.setEnabledState(built.sun, DISABLED);
        stepTimes(world, SETTLE_STEPS);
        expect(em.getComponent<Children>(built.root, Children)!.has(bullet)).toBe(true);
        em.destroyEntity(built.meshHolder);

        const result = applySceneInPlace(world, registry, snapshot, {assets: platformSceneAssetLoader(platform)});
        expect(result.report).toEqual(EMPTY_LOAD_REPORT);

        expect(em.exists(bullet)).toBe(false);
        expect(em.getComponent<Children>(built.root, Children)!.has(bullet)).toBe(false);
        expect(Vec.toArray(em.getComponent<LocalPosition>(built.root, LocalPosition)!.xyz)).toEqual([10, -2, 3]);
        expect(em.getComponent<TextSprite>(built.label, TextSprite)!.image).toEqual(["hi", "there"]);
        expect(em.hasComponent(built.label, LocalPosition)).toBe(false);
        expect(em.getComponent<Sprite>(built.child, Sprite)!.tint).toBe(0x123456);
        expect(em.hasComponent(built.child, GameTag)).toBe(true);
        expect(em.isEnabled(built.asleep)).toBe(false);
        expect(em.isEnabled(built.sun)).toBe(true);

        const meshIndex = recordIndexNamed(snapshot.document, "meshHolder");
        const recreated = result.entities[meshIndex];
        expect(recreated === built.meshHolder).toBe(false);
        expect(em.nameOf(recreated)).toBe("meshHolder");
        expect(em.getComponent<RenderMesh>(recreated, RenderMesh)!.mesh!.sourcePath).toBe(MESH_PATH);
        expect(em.getComponent<Parent>(built.moon, Parent)!.entity).toBe(recreated);
        expect(result.entities.filter((entity, index) => index !== meshIndex && entity !== snapshot.entities[index])).toEqual([]);

        stepTimes(world, SETTLE_STEPS);
        expect(em.getComponent<Children>(recreated, Children)!.children).toEqual([built.moon]);
        expect(matrixOf(world, built.moon)[TRANSLATION_COLUMN + 1]).toBeCloseTo(1, MATRIX_DIGITS);
        expect(matrixOf(world, built.moon)[TRANSLATION_COLUMN + 2]).toBeCloseTo(5, MATRIX_DIGITS);

        const restored = serializeWorld(world, registry);
        expect(restored.report.skippedComponentTypes).toEqual([{typeName: "GameTag", entityCount: 1}]);
        expect(withNamedReferences(restored.document)).toEqual(withNamedReferences(snapshot.document));
    });

    test("applySceneInPlace leaves unchanged components unwritten", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const world = newWorld(platform);
        const built = buildEveryComponentWorld(world, platform);
        const snapshot = serializeWorld(world, registry);
        const mesh = world.entityManager.getComponent<RenderMesh>(built.meshHolder, RenderMesh)!.mesh;
        const image = world.entityManager.getComponent<Sprite>(built.child, Sprite)!.image;
        let meshLoads = 0;
        const countingLoader = platformSceneAssetLoader(platform);
        const assets: SceneAssetLoader = {
            ...countingLoader,
            loadCached<A>(kind: string, path: string, load: () => A): A {
                if (kind === MESH_ASSET_TYPE_NAME) meshLoads++;
                return countingLoader.loadCached(kind, path, load);
            },
        };
        applySceneInPlace(world, registry, snapshot, {assets});
        expect(meshLoads).toBe(0);
        expect(world.entityManager.getComponent<RenderMesh>(built.meshHolder, RenderMesh)!.mesh).toBe(mesh);
        expect(world.entityManager.getComponent<Sprite>(built.child, Sprite)!.image).toBe(image);
    });

    test("applySceneInPlace needs one live entity per document entity", () => {
        const world = newWorld(memoryPlatform());
        const snapshot = serializeWorld(world, engineRegistry());
        expect(() => applySceneInPlace(world, engineRegistry(), {document: snapshot.document, entities: [world.entityManager.createEntity()]}))
            .toThrow("the snapshot lists 1 entities for 0 document entities");
    });
});

describe("chosen record ids", () => {
    const CHOSEN_IDS = [7, 3, 12];

    function family(world: World): Entity[] {
        const em = world.entityManager;
        const root = em.createEntity("root", [new LocalPosition(), new LocalToWorld()]);
        const child = em.createEntity("child", [new LocalPosition(1, 0, 0), new LocalToWorld(), new Parent(root)]);
        const row = new UiListRow();
        row.list = child;
        const pointing = em.createEntity("pointing", [row]);
        return [root, child, pointing];
    }

    test("each record takes its chosen id and every reference is written with it", () => {
        const platform = memoryPlatform();
        const registry = engineRegistry();
        const world = newWorld(platform);
        const entities = family(world);
        const saved = serializeWorld(world, registry, {recordIdsOf: inOrder => inOrder.map(entity => CHOSEN_IDS[entities.indexOf(entity)])});
        expect(saved.document.entities.map(record => record.id)).toEqual(CHOSEN_IDS);
        expect(saved.document.entities[1].components.Parent).toEqual({entity: CHOSEN_IDS[0]});
        expect(saved.document.entities[2].components.UiListRow.list).toBe(CHOSEN_IDS[1]);

        const target = newWorld(platform);
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        expect(target.entityManager.getComponent<Parent>(loaded.entities[1], Parent)!.entity).toBe(loaded.entities[0]);
        expect(target.entityManager.getComponent<UiListRow>(loaded.entities[2], UiListRow)!.list).toBe(loaded.entities[1]);
        expect(serializeWorld(target, registry, {recordIdsOf: inOrder => inOrder.map(entity => CHOSEN_IDS[loaded.entities.indexOf(entity)])}).document)
            .toEqual(saved.document);
    });

    test("a subtree saves with the ids chosen for its own entities", () => {
        const world = newWorld(memoryPlatform());
        const entities = family(world);
        const saved = serializeEntities(world, engineRegistry(), [entities[0]], {recordIdsOf: inOrder => inOrder.map(entity => CHOSEN_IDS[entities.indexOf(entity)])});
        expect(saved.document.entities.map(record => [record.id, record.name])).toEqual([[CHOSEN_IDS[0], "root"], [CHOSEN_IDS[1], "child"]]);
        expect(saved.document.entities[1].components.Parent).toEqual({entity: CHOSEN_IDS[0]});
    });

    test("ids that repeat, are not whole numbers above zero, or do not match the entity count are refused", () => {
        const world = newWorld(memoryPlatform());
        family(world);
        const registry = engineRegistry();
        expect(() => serializeWorld(world, registry, {recordIdsOf: () => [4, 4, 5]})).toThrow("were both given the record id 4");
        expect(() => serializeWorld(world, registry, {recordIdsOf: () => [0, 1, 2]})).toThrow("was given the record id 0");
        expect(() => serializeWorld(world, registry, {recordIdsOf: () => [1.5, 2, 3]})).toThrow("was given the record id 1.5");
        expect(() => serializeWorld(world, registry, {recordIdsOf: () => [1, 2]})).toThrow("2 record ids were chosen for 3 entities");
    });
});
