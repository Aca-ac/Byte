import { Film, Music, Clapperboard } from "lucide-react";
import type { GeneratedTimeline } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

interface TimelinePanelProps {
  timeline: GeneratedTimeline;
  selectedSceneId: string | null;
  onSelectScene: (id: string) => void;
}

function formatTimecode(totalSeconds: number) {
  const rounded = Math.round(totalSeconds);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function TimelinePanel({
  timeline,
  selectedSceneId,
  onSelectScene,
}: TimelinePanelProps) {
  const { t } = useTranslation();

  // Calculate start percentage of selected scene
  let selectedStartPct = 0;
  if (selectedSceneId) {
    let currentDuration = 0;
    for (const scene of timeline.scenes) {
      if (scene.id === selectedSceneId) {
        break;
      }
      currentDuration += scene.durationSeconds;
    }
    selectedStartPct = timeline.totalDurationSeconds > 0
      ? (currentDuration / timeline.totalDurationSeconds) * 100
      : 0;
  }

  return (
    <section
      className="panel timeline-panel"
      aria-labelledby="timeline-title"
    >
      <div className="panel-heading">
        <Clapperboard size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.timeline.kicker")}</span>
          <h2 id="timeline-title">{t("panel.timeline.title")}</h2>
        </div>
        <span className="panel-badge">
          {timeline.scenes.length} {t("timeline.scenes")}
        </span>
        <div className="tl-timecode">
          {formatTimecode(timeline.totalDurationSeconds)}
        </div>
      </div>

      <div className="tl-ruler">
        <span>00:00</span>
        <span>{formatTimecode(timeline.totalDurationSeconds * 0.25)}</span>
        <span>{formatTimecode(timeline.totalDurationSeconds * 0.5)}</span>
        <span>{formatTimecode(timeline.totalDurationSeconds * 0.75)}</span>
        <span>{formatTimecode(timeline.totalDurationSeconds)}</span>
      </div>

      <div className="tl-tracks-container">
        {selectedSceneId && (
          <div
            className="tl-playhead"
            style={{
              left: `calc(48px + 8px + (100% - 64px) * ${selectedStartPct} / 100)`,
              transition: "left 0.35s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />
        )}
        <div className="tl-track">
          <div className="tl-track-label">
            <Film size={12} aria-hidden="true" />
            <span>V1</span>
          </div>
          <div className="tl-clips">
            {timeline.scenes.map((scene) => {
              const isSelected = selectedSceneId === scene.id;
              const hasGap =
                scene.gapHandledBy && scene.gapHandledBy !== "direct_asset";

              return (
                <article
                  key={scene.id}
                  className={`tl-clip ${isSelected ? "is-selected" : ""} ${
                    hasGap ? "has-gap" : ""
                  }`}
                  style={{ flex: `${scene.durationSeconds} 1 0%`, minWidth: "40px" }}
                  onClick={() => onSelectScene(scene.id)}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectScene(scene.id);
                    }
                  }}
                >
                  <span className="tl-clip-dur">{scene.durationSeconds}s</span>
                  <div className="tl-clip-label">{scene.title}</div>
                </article>
              );
            })}
          </div>
        </div>

        <div className="tl-track">
          <div className="tl-track-label">
            <Music size={12} aria-hidden="true" />
            <span>A1</span>
          </div>
          <div className="tl-clips">
            {timeline.scenes.map((scene) => {
              return (
                <div
                  key={`audio-${scene.id}`}
                  className="tl-clip audio"
                  style={{ flex: `${scene.durationSeconds} 1 0%`, minWidth: "40px" }}
                  aria-hidden="true"
                >
                  <svg
                    className="waveform-svg"
                    viewBox="0 0 100 20"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M0,10 L5,2 L10,18 L15,5 L20,15 L25,1 L30,19 L35,8 L40,12 L45,4 L50,16 L55,7 L60,13 L65,3 L70,17 L75,6 L80,14 L85,9 L90,11 L95,5 L100,10"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                      opacity="0.7"
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
