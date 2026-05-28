const TEMPLATE_IDS = [
  "local-life-record",
  "emotional-minimal",
  "knowledge-explainer",
] as const;

const ASSET_TYPES = ["video", "image", "text", "audio"] as const;

const PACING_VALUES = ["slow", "balanced", "fast"] as const;
const SUBTITLE_DENSITY_VALUES = ["low", "medium", "high"] as const;

const PHASES = [
  "hook",
  "setup",
  "development",
  "proof",
  "transition",
  "cta",
] as const;

/** JSON Schema for POST /api/analyze-sample */
export const analyzeSampleBodySchema = {
  type: "object",
  required: ["sampleName", "templateId"],
  additionalProperties: false,
  properties: {
    sampleName: { type: "string", minLength: 1 },
    templateId: { type: "string", enum: [...TEMPLATE_IDS] },
    durationSeconds: { type: "number", minimum: 0 },
  },
} as const;

/** JSON Schema for POST /api/generate */
export const generateBodySchema = {
  type: "object",
  required: ["structure", "brief"],
  additionalProperties: false,
  properties: {
    structure: {
      type: "object",
      required: [
        "id",
        "title",
        "templateId",
        "sourceVideoName",
        "sampleSummary",
        "durationSeconds",
        "slots",
        "pacing",
        "style",
        "explainabilityNotes",
      ],
      additionalProperties: false,
      properties: {
        id: { type: "string", minLength: 1 },
        title: { type: "string", minLength: 2 },
        templateId: { type: "string", enum: [...TEMPLATE_IDS] },
        sourceVideoName: { type: "string", minLength: 1 },
        sampleSummary: { type: "string", minLength: 8 },
        durationSeconds: { type: "number", exclusiveMinimum: 0 },
        slots: {
          type: "array",
          minItems: 3,
          items: {
            type: "object",
            required: [
              "id",
              "phase",
              "role",
              "beat",
              "targetDurationSeconds",
              "visualNeed",
              "requiredAssetTypes",
              "packaging",
              "confidence",
            ],
            additionalProperties: false,
            properties: {
              id: { type: "string", minLength: 1 },
              phase: { type: "string", enum: [...PHASES] },
              role: { type: "string", minLength: 2 },
              beat: { type: "string", minLength: 2 },
              targetDurationSeconds: { type: "number", exclusiveMinimum: 0 },
              visualNeed: { type: "string", minLength: 2 },
              requiredAssetTypes: {
                type: "array",
                minItems: 1,
                items: { type: "string", enum: [...ASSET_TYPES] },
              },
              packaging: {
                type: "array",
                items: { type: "string", minLength: 1 },
              },
              audioCue: { type: "string" },
              confidence: { type: "number", minimum: 0, maximum: 1 },
            },
          },
        },
        pacing: {
          type: "object",
          required: ["averageShotSeconds", "rhythmCurve"],
          additionalProperties: false,
          properties: {
            averageShotSeconds: { type: "number", exclusiveMinimum: 0 },
            rhythmCurve: {
              type: "array",
              minItems: 2,
              items: {
                type: "object",
                required: ["atSecond", "intensity", "note"],
                additionalProperties: false,
                properties: {
                  atSecond: { type: "number", minimum: 0 },
                  intensity: { type: "number", minimum: 0, maximum: 1 },
                  note: { type: "string", minLength: 1 },
                },
              },
            },
          },
        },
        style: {
          type: "object",
          required: ["toneKeywords", "subtitleDensity", "packagingTags"],
          additionalProperties: false,
          properties: {
            toneKeywords: {
              type: "array",
              minItems: 1,
              items: { type: "string", minLength: 1 },
            },
            subtitleDensity: {
              type: "string",
              enum: [...SUBTITLE_DENSITY_VALUES],
            },
            packagingTags: {
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
        },
        explainabilityNotes: {
          type: "array",
          items: { type: "string", minLength: 1 },
        },
      },
    },
    brief: {
      type: "object",
      required: [
        "id",
        "templateId",
        "title",
        "audience",
        "goal",
        "keyMessage",
        "sourceText",
      ],
      additionalProperties: false,
      properties: {
        id: { type: "string", minLength: 1 },
        templateId: { type: "string", enum: [...TEMPLATE_IDS] },
        title: { type: "string", minLength: 2 },
        audience: { type: "string", minLength: 2 },
        goal: { type: "string", minLength: 2 },
        keyMessage: { type: "string", minLength: 2 },
        sourceText: { type: "string", minLength: 2 },
        constraints: {
          type: "array",
          items: { type: "string", minLength: 1 },
        },
      },
    },
    materials: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "type", "label", "description", "tags", "strength"],
        additionalProperties: false,
        properties: {
          id: { type: "string", minLength: 1 },
          type: { type: "string", enum: [...ASSET_TYPES] },
          label: { type: "string", minLength: 1 },
          description: { type: "string", minLength: 2 },
          tags: {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          usableForSlotIds: {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          strength: { type: "number", minimum: 0, maximum: 1 },
        },
      },
    },
    options: {
      type: "object",
      additionalProperties: false,
      properties: {
        pacing: { type: "string", enum: [...PACING_VALUES] },
        subtitleDensity: {
          type: "string",
          enum: [...SUBTITLE_DENSITY_VALUES],
        },
        versionLabel: { type: "string", minLength: 1 },
      },
    },
  },
} as const;
