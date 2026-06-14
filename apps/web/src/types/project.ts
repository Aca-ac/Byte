import type {
  ContentBrief,
  CreativeAnswer,
  CreativeQuestionSet,
  CreativeRun,
  ExecutablePlan,
  GeneratedTimeline,
  KnowledgeMatchSummary,
  MaterialAsset,
  MaterialDiagnosis,
  ProjectVersion,
  ProjectVideoJobSummary,
  StoryboardDraft,
  TemplateId,
  ViralStructure,
} from "@bod/shared";

// ── Project lifecycle ──────────────────────────────────────────

export type ProjectStatus =
  | "draft"
  | "uploaded"
  | "analyzed"
  | "brief"
  | "diagnosis"
  | "plan-ready"
  | "generating"
  | "exported"
  | "failed";

// ── Reference video metadata ──────────────────────────────────

export interface ReferenceVideo {
  fileName: string;
  storedAs?: string;
  coverUrl?: string;
  durationSeconds?: number;
  sizeBytes?: number;
  uploadedAt: string;
}

// ── Full project data ─────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  templateId: TemplateId;

  // Reference video
  referenceVideo: ReferenceVideo | null;
  structure: ViralStructure | null;

  // User content
  brief: ContentBrief | null;
  materials: MaterialAsset[];

  // Analysis results
  gapReport: {
    coveredCount: number;
    totalCount: number;
    weakCount: number;
    missingCount: number;
  } | null;
  timeline: GeneratedTimeline | null;
  creativeQuestions?: CreativeQuestionSet | null;
  creativeAnswers?: CreativeAnswer[];
  storyboard?: StoryboardDraft | null;
  materialDiagnosis?: MaterialDiagnosis | null;
  executablePlan?: ExecutablePlan | null;
  creativeRun?: CreativeRun | null;
  knowledgeMatches?: KnowledgeMatchSummary[];
  versions?: ProjectVersion[];
  videoJobs: ProjectVideoJobSummary[];

  // Timestamps
  createdAt: string;
  updatedAt: string;
}

// ── Lightweight list item ─────────────────────────────────────

export type ProjectListItem = Pick<
  Project,
  "id" | "name" | "status" | "templateId" | "createdAt" | "updatedAt"
> & {
  referenceVideoName?: string;
  materialCoverage?: string; // e.g. "4/6"
};

// ── Status display config ─────────────────────────────────────

export const PROJECT_STATUS_CONFIG: Record<
  ProjectStatus,
  { labelKey: string; className: string }
> = {
  draft: { labelKey: "project.status.draft", className: "project-status--draft" },
  uploaded: { labelKey: "project.status.uploaded", className: "project-status--uploaded" },
  analyzed: { labelKey: "project.status.analyzed", className: "project-status--analyzed" },
  brief: { labelKey: "project.status.brief", className: "project-status--brief" },
  diagnosis: { labelKey: "project.status.diagnosis", className: "project-status--diagnosis" },
  "plan-ready": { labelKey: "project.status.plan-ready", className: "project-status--plan-ready" },
  generating: { labelKey: "project.status.generating", className: "project-status--generating" },
  exported: { labelKey: "project.status.exported", className: "project-status--exported" },
  failed: { labelKey: "project.status.failed", className: "project-status--failed" },
};
