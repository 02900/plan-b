/**
 * The short code on each video's badge in the playlist and the bar above the player. A video
 * the plan gives a code (`code`) shows it; a short id is shown as it is; an overview video
 * shows the plan's badge (`overview`). A long id with no code gets its place in its track
 * instead (`1.4` is the fourth video of track 1), so a badge always fits on one line.
 */
import type { Video } from "../../../engine/types.ts";

type Badged = Pick<Video, "id" | "track" | "code">;

const LONGEST_ID = 4;
const LONGEST_CODE = 6;
const LONGEST_OVERVIEW = 10;

const fits = (text: string, longest: number) => text.length > 0 && text.length <= longest && !/\s/.test(text);

/** Each video's badge text, by video id. */
export function badgesOf(videos: Badged[], overview: string): Map<string, string> {
  const badges = new Map<string, string>();
  const placeInTrack = new Map<string, number>();
  for (const v of videos) {
    const n = (placeInTrack.get(v.track) ?? 0) + 1;
    placeInTrack.set(v.track, n);
    if (v.track === "0") badges.set(v.id, fits(overview, LONGEST_OVERVIEW) ? overview : String(n));
    else if (v.code !== undefined && fits(v.code, LONGEST_CODE)) badges.set(v.id, v.code);
    else if (fits(v.id, LONGEST_ID)) badges.set(v.id, v.id);
    else badges.set(v.id, v.track.length <= 2 ? `${v.track}.${n}` : String(n));
  }
  return badges;
}

/** The badges' shared minimum width, so the titles of a list start in one column. */
export function badgeWidth(videos: Badged[], badges: Map<string, string>): string {
  const longest = Math.max(0, ...videos.filter((v) => v.track !== "0").map((v) => badges.get(v.id)?.length ?? 0));
  return `max(2.5rem, calc(${longest}ch + 0.75rem))`;
}
