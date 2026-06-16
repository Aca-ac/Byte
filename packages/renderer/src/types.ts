// Render descriptors for the stitched "film" composition. Unlike the semantic
// TimelineScene (which says what a scene means), these say how to RENDER a
// resolved scene: an embedded clip, an image, a generated card, or motion
// graphics — with media URLs already resolved by the API.

export type RenderSceneKind = "clip" | "image" | "card" | "title" | "motion";

export interface RenderSceneInput {
  id: string;
  kind: RenderSceneKind;
  /** Absolute URL reachable by the headless renderer (Seedance clip or /media asset). */
  mediaUrl?: string;
  title: string;
  subtitle: string;
  packaging: string[];
  durationSeconds: number;
  /** Optional accent color override (CSS color). */
  accent?: string;
}
