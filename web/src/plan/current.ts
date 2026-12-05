// The plan on screen. Set by PlanView on every render; read by the helpers the report, the
// comments and the progress chips call outside React.

import { mediaUrl as media, type PhaseProgress, type PlanData } from "../api";

let key = "";
let data: PlanData | null = null;

export function setCurrentPlan(planKey: string, planData: PlanData | null): void {
  key = planKey;
  data = planData;
}

/** URL of a file under the current plan's media/. */
export const mediaUrl = (file: string): string => media(key, file);
export const currentKey = (): string => key;
export const commentsUrl = (): string => `/api/comments/${key}`;
/** Where the owner sends an image for a thread (POST), and where one is read or removed (`/<name>`). */
export const commentImagesUrl = (): string => `/api/comment-images/${key}`;
export const commentImageUrl = (name: string): string => `${commentImagesUrl()}/${encodeURIComponent(name)}`;
export const reportOf = (videoId: string): string => data?.reports[videoId] ?? "";
export const progressOf = (videoId: string): PhaseProgress | null => data?.phases[videoId] ?? null;
