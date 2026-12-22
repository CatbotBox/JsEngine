export type {
    AliasedNumberKind,
    AssetFieldType,
    ComponentPersistence,
    ComponentSchema,
    CustomFieldType,
    EntityFieldSchema,
    EntityFieldType,
    EnumFieldSchema,
    EnumFieldType,
    EnumMember,
    EnumValue,
    FieldAlias,
    FieldKeyed,
    FieldKind,
    FieldSchema,
    FieldType,
    FieldTypeCodec,
    FieldTypeDefinition,
    FieldTypeResolver,
    IntegerFieldType,
    ListFieldType,
    NumberFieldOptions,
    NumberFieldType,
    PlainFieldKind,
    PlainFieldSchema,
    PlainFieldType,
    ReplicatedFieldOptions,
    ResourceSchema,
    StringFieldSchema,
    StringFieldType,
    StructFieldType,
} from "./fieldSchema";
export {categoryOf, DEFAULT_COMPONENT_CATEGORY, fieldAlias, hasEntityFields, isEntityField, refersToEntities} from "./fieldSchema";
export {BUILT_IN_ASSET_SCHEME, BUILT_IN_MESH_PATHS, builtInAssetPath, isBuiltInAssetPath, UNIT_CUBE_MESH_PATH} from "./builtInAssets";
export type {Int, Quat, Rgb, TextLines} from "./fieldTypeAliases";
export {authoredOrDefaultJson, createStructValue, defaultAssetFields, defaultAssetJsonOf, defaultFieldValue, withDefaultAssets} from "./fieldDefaults";
export {
    ComponentSchemaBuilder,
    componentSchema,
    FieldListBuilder,
    ResourceSchemaBuilder,
    resourceSchema,
    StructFieldsBuilder,
    structFields,
} from "./componentSchemaBuilder";
export type {
    AssetFieldBuildOptions,
    EntityFieldOptions,
    FieldKey,
    IntegerFieldBuildOptions,
    KeysOfType,
    ListKey,
    NullableStructKey,
    NumberFieldBuildOptions,
    StringFieldBuildOptions,
    StructFieldBuildOptions,
    StructKey,
    WritableKeys,
} from "./componentSchemaBuilder";
export {ComponentSchemaRegistry, STATIC_SCHEMA_KEY} from "./componentSchemaRegistry";
export type {GeneratedComponentOptions} from "./componentSchemaRegistry";
export {registerSchemaEntries} from "./schemaEntries";
export type {
    AssetTypeEntry,
    ComponentClassEntry,
    ComponentSchemaEntry,
    FieldAliasEntry,
    FieldTypeEntry,
    GeneratedComponentEntry,
    GeneratedResourceEntry,
    OtherBackendTypesEntry,
    ResourceClassEntry,
    ResourceSchemaEntry,
    SchemaEntry,
} from "./schemaEntries";
export {
    ACTIVE_SCENE_SCHEMA_ENTRY,
    PREFAB_ASSET_TYPE_ENTRY,
    PREFAB_INSTANCE_SCHEMA_ENTRY,
    SCENE_INSTANCE_SCHEMA_ENTRY,
    SCENE_MANAGER_SCHEMAS,
} from "./schemas";
export {
    ENGINE_ASSET_TYPES,
    MESH_ASSET_TYPE,
    MESH_ASSET_TYPE_NAME,
    PREFAB_ASSET_TYPE,
    PREFAB_ASSET_TYPE_NAME,
    PREFAB_FILE_SUFFIX,
    SHADER_ASSET_TYPE,
    SHADER_ASSET_TYPE_NAME,
    SPRITE_IMAGE_ASSET_TYPE,
    SPRITE_IMAGE_ASSET_TYPE_NAME,
} from "./assetTypes";
export type {AssetType, InlineAssetCodec} from "./assetTypes";
export {AssetPreloadPolicy} from "./assetPreloadPolicy";
export {assetPreloadPolicySchemaMembers} from "./assetPreloadPolicySchema";
export {PrefabAsset} from "./prefabAsset";
export {requirePrefab} from "./requirePrefab";
export {PrefabSpawner, prefabSpawnerOf} from "./prefabSpawner";
export {PrefabTemplate, SpawnedPrefab} from "./prefabTemplate";
export type {PrefabSourcePathReceiver} from "./prefabSpawner";
export type {PrefabSpawnerSettings} from "./prefabCompiler";
export {
    DATA_ASSET_FILE_SUFFIX,
    DATA_ASSET_FORMAT,
    DATA_ASSET_MIGRATIONS,
    DATA_ASSET_VERSION,
    dataAssetDocumentText,
    dataAssetPathOf,
    migrateDataAssetJson,
    newDataAssetDocument,
    parseDataAssetDocument,
} from "./dataAssetDocument";
export type {DataAssetDocument} from "./dataAssetDocument";
export {DataAssets, dataAssetsOf, encodeDataAssetFields, serializeDataAsset} from "./dataAssets";
export type {DataAssetReloaded, DataAssetSchemaChanges, DataAssetsSettings} from "./dataAssets";
export {DEFAULT_SCHEMA_CHANGE_POLICY, describeSchemaChange, SchemaChangeCollector} from "./schemaChanges";
export {
    ENGINE_COMPONENT_CATEGORIES,
    ENGINE_SCHEMAS,
    registerEngineComponentSchemas,
    SPRITE_PATTERN_COLOR_TYPE_NAME,
    spritePatternColorFieldType,
} from "./engineComponentSchemas";
export {
    GAMEPAD_AXIS_BINDING_FIELD_TYPE,
    GAMEPAD_AXIS_BINDING_TYPE_NAME,
    GAMEPAD_AXIS_DIRECTION_FIELD_TYPE,
    GAMEPAD_AXIS_DIRECTION_TYPE_NAME,
    GAMEPAD_AXIS_FIELD_TYPE,
    GAMEPAD_AXIS_TYPE_NAME,
    GAMEPAD_BUTTON_FIELD_TYPE,
    GAMEPAD_BUTTON_TYPE_NAME,
    INPUT_MAP_ACTION_FIELD_TYPE,
    INPUT_MAP_ACTION_TYPE_NAME,
    INPUT_MAP_SCHEMA,
    KEY_CHORD_FIELD_TYPE,
    KEY_CHORD_TYPE_NAME,
    KEY_FIELD_TYPE,
    KEY_TYPE_NAME,
    POINTER_BUTTON_FIELD_TYPE,
    POINTER_BUTTON_TYPE_NAME,
} from "./inputMapSchema";
export {inferComponentSchema} from "./inferredSchema";
export {EditorOnly} from "./editorOnly";
export {PrefabInstance} from "./prefabInstance";
export {
    ACTIVE_SCENE_RESOURCE_NAME,
    ActiveScene,
    NO_SCENE_ID,
    SCENE_INSTANCE_COMPONENT_NAME,
    SceneInstance,
    withoutSceneMembership,
} from "./sceneInstance";
export {SceneLoadCancelledError, SceneManager} from "./sceneManager";
export {SceneLoader} from "./sceneLoader";
export {sceneLoadInProgress, SceneLoadTask, startSceneLoad} from "./sceneLoadTask";
export type {
    LoadedScene,
    PersistentEntityPolicy,
    PreparedScene,
    SceneActivation,
    SceneDocumentLoadRequest,
    SceneHandle,
    SceneLoadedListener,
    SceneLoadMode,
    SceneLoadRequest,
    SceneManagerOptions,
    ScenePreload,
} from "./sceneManager";
export {
    childEntitiesOf,
    orderedSceneRoots,
    parentEntityOf,
    SceneRootOrder,
    setSceneRootOrder,
    siblingOrderOf,
    untrackedComponentOf,
} from "./sceneHierarchy";
export type {SiblingOrder} from "./sceneHierarchy";
export {decodeFieldValue, encodeFieldValue, readSceneEntityId} from "./fieldValueCodec";
export {assignFieldValue} from "./fieldAssignment";
export type {FieldDecodeContext, FieldEncodeContext} from "./fieldValueCodec";
export {
    COMPONENTS_MOVED_TO_RESOURCES,
    FIRST_SCENE_ENTITY_ID,
    SCENE_DOCUMENT_FORMAT,
    SCENE_DOCUMENT_MIGRATIONS,
    SCENE_DOCUMENT_VERSION,
    isSceneJsonObject,
    migrateSceneJson,
    parseSceneDocument,
    sceneDocumentText,
    sceneJsonEquals,
} from "./sceneDocument";
export {migrateDocumentJson, oldestMigratedVersion, withRenamedKey} from "./documentMigrations";
export type {DocumentMigration, DocumentMigrations} from "./documentMigrations";
export type {SceneDocument, SceneEntityRecord, SceneFieldValues, SceneJsonObject, SceneJsonValue} from "./sceneDocument";
export {platformSceneAssetLoader} from "./sceneAssets";
export {assetReferencePreloads, preloadAssetReferences} from "./assetPreload";
export {assetReferencesOfEditedFields, assetReferencesOfFields, LOAD_ON_DEMAND_FIELD_KEY, sceneAssetPaths} from "./sceneAssetReferences";
export type {DataAssetSource, SceneAssetKind, SceneAssetLoader} from "./sceneAssets";
export type {AssetPreload} from "./assetPreload";
export type {SceneAssetReference} from "./sceneAssetReferences";
export {serializeEntities, serializeWorld} from "./sceneSerialization";
export {encodeSavedFields, savedFieldJson} from "./savedFields";
export {deserializeInto, instantiateDocument} from "./sceneDeserialization";
export {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "./sceneDocumentPaths";
export {isSceneEntity, sceneEntitiesInCreationOrder} from "./sceneEntityRows";
export {applySceneInPlace} from "./sceneInPlaceApply";
export type {SceneSaveOptions, SceneSnapshot, SerializedScene} from "./sceneSerialization";
export type {InstantiatedDocument, InstantiateOptions} from "./sceneDeserialization";
export type {SceneLoadOptions, SceneLoadResult, UnknownComponentTypePolicy} from "./sceneLoadPlan";
export type {SceneLoadReport, SceneSaveReport, SkippedComponentType} from "./sceneReports";
export type {SchemaChange, SchemaChangePolicy} from "./schemaChanges";
export {decodeBase64, encodeBase64} from "./base64";
