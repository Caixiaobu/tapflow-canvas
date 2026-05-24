/**
 * @fileoverview Shared type definitions for the TapFlow Canvas project.
 *
 * These JSDoc typedefs provide IDE autocompletion and documentation
 * without requiring a TypeScript build step. Enable per-file checking
 * with `// @ts-check` at the top of any .js/.jsx file.
 *
 * @module types
 */

// ─── Canvas Node Types ────────────────────────────────────────────

/**
 * @typedef {'text' | 'image' | 'video' | 'audio' | 'editor' | 'upload'} NodeType
 */

/**
 * @typedef {'high' | 'medium' | 'low'} ImageQuality
 */

/**
 * @typedef {'auto' | 'text_to_image' | 'commercial_poster' | 'product_concept' | 'product_replace' | 'image_edit' | 'style_transfer' | 'background_replace'} ImageTaskMode
 */

/**
 * @typedef {'auto' | '1536x1536' | '1536x864' | '864x1536' | '1536x1152' | '1152x1536' | '1536x1024' | '1024x1536'} ImageSize
 */

/**
 * Node data — the payload stored in each canvas node's `data` property.
 * All fields are optional because nodes can be partially constructed.
 *
 * @typedef {Object} TapNodeData
 * @property {NodeType}     [nodeType]
 * @property {string}       [name]
 * @property {string}       [body]
 * @property {string}       [model]
 * @property {string}       [cameraMove]
 * @property {number}       [focalLength]
 * @property {number}       [aperture]
 * @property {number}       [depth]
 * @property {boolean}      [focusTracking]
 * @property {number}       [lightAngle]
 * @property {ImageSize}    [size]
 * @property {number}       [runs]
 * @property {boolean}      [loading]
 * @property {number|null}  [generationProgress]
 * @property {string}       [generationStatus]
 * @property {number|null}  [generationStartedAt]
 * @property {string}       [imageUrl]
 * @property {number|null}  [imageWidth]
 * @property {number|null}  [imageHeight]
 * @property {string}       [controlPrompt]
 * @property {ImageSize}    [controlSize]
 * @property {ImageQuality} [controlQuality]
 * @property {ImageTaskMode}[controlTaskMode]
 * @property {boolean}      [panelExpanded]
 * @property {string}       [error]
 * @property {boolean}      [isTextEditing]
 * @property {string}       [textEditValue]
 */

/**
 * A single node on the @xyflow/react canvas.
 *
 * @typedef {Object} TapNode
 * @property {string}      id
 * @property {NodeType}    type
 * @property {{ x: number, y: number }} position
 * @property {TapNodeData} data
 */

/**
 * A connection between two canvas nodes.
 *
 * @typedef {Object} TapEdge
 * @property {string}  id
 * @property {string}  source     - Source node id
 * @property {string}  target     - Target node id
 * @property {string}  [sourceHandle]
 * @property {string}  [targetHandle]
 */

// ─── Workspace Types ──────────────────────────────────────────────

/**
 * @typedef {Object} ProjectSummary
 * @property {string}  id
 * @property {string}  name
 * @property {number}  createdAt
 * @property {number}  updatedAt
 */

/**
 * @typedef {Object} ProjectRecord
 * @property {TapNode[]} nodes
 * @property {TapEdge[]} edges
 * @property {{ x: number, y: number, zoom: number }} viewport
 * @property {number}    time
 */

/**
 * @typedef {Object} WorkspaceSnapshot
 * @property {number}                         version
 * @property {string}                         savedAt
 * @property {string}                         activeProjectId
 * @property {ProjectSummary[]}               projects
 * @property {Record<string, ProjectRecord>}  projectRecords
 * @property {Record<string, Array>}          histories
 */

// ─── Node Type Config ─────────────────────────────────────────────

/**
 * @typedef {Object} NodeTypeConfig
 * @property {string}   label      - Display label in Chinese
 * @property {Function} icon       - Lucide icon component
 * @property {string}   tone       - Accent color (CSS value)
 * @property {string}   preview    - Default body/preview text
 * @property {string}   modelGroup - Key into {@link modelOptions}
 */

// ─── Settings Types ───────────────────────────────────────────────

/**
 * @typedef {Object} ImageSettings
 * @property {string}  apiUrl
 * @property {string}  editApiUrl
 * @property {string}  model
 * @property {string}  [apiKey]
 * @property {string}  [apiKeyPreview]
 * @property {boolean} [hasApiKey]
 */

/**
 * @typedef {Object} ChatSettings
 * @property {string}  baseUrl
 * @property {string}  model
 * @property {string}  [apiKey]
 * @property {string}  [apiKeyPreview]
 * @property {boolean} [hasApiKey]
 */

/**
 * @typedef {Object} AppSettings
 * @property {ImageSettings} image
 * @property {ChatSettings}  chat
 * @property {boolean}       [managed]
 * @property {boolean}       [managedLoaded]
 */

// ─── Image Generation Types ───────────────────────────────────────

/**
 * @typedef {Object} ReferenceImage
 * @property {string} imageUrl
 * @property {string} [name]
 * @property {string} [nodeId]
 * @property {number} [index]
 */

/**
 * @typedef {Object} ImageGenerationPayload
 * @property {string}           prompt
 * @property {string}           [size]
 * @property {ImageQuality}     [quality]
 * @property {ImageTaskMode}    [taskMode]
 * @property {ReferenceImage[]} [referenceImages]
 * @property {number}           [batchCount]
 */

/**
 * @typedef {Object} ImageGenerationResult
 * @property {string[]} [imageUrls]
 * @property {string}   [imageUrl]
 * @property {string}   [error]
 * @property {number}   [imageWidth]
 * @property {number}   [imageHeight]
 */

// ─── Design Lab Types ─────────────────────────────────────────────

/**
 * @typedef {Object} DesignLabItem
 * @property {string}  id
 * @property {string}  name
 * @property {string}  [imageUrl]
 * @property {string}  [analysis]
 * @property {string}  [body]
 * @property {string}  [type]
 */

/**
 * @typedef {Object} ProductKnowledgeEntry
 * @property {string}   id
 * @property {string}   name
 * @property {string}   [profile]
 * @property {string[]} [tags]
 * @property {boolean}  [enabled]
 */

// ─── Generation History Types ─────────────────────────────────────

/**
 * @typedef {Object} GenerationHistoryEntry
 * @property {string}  id
 * @property {string}  nodeId
 * @property {string}  prompt
 * @property {string}  imageUrl
 * @property {string}  [title]
 * @property {string}  [model]
 * @property {number}  [createdAt]
 */

export {}
