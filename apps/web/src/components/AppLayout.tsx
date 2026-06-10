import { NavLink, useLocation } from "react-router-dom";
import {
  Sparkles, Moon, Sun, Languages, Activity, Settings,
  FolderOpen, Upload, Search, FileText, AlertTriangle,
  Film, Play, Scissors,
} from "lucide-react";
import { DynamicBackground } from "./DynamicBackground";
import { useTheme } from "../contexts/ThemeContext";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";

// ── Legacy 3-step wizard ───────────────────────────────────────

const legacySteps = [
  { to: "/parse", index: "01", labelKey: "nav.step.parse", descKey: "nav.step.parse.desc" },
  { to: "/imitate", index: "02", labelKey: "nav.step.imitate", descKey: "nav.step.imitate.desc" },
  { to: "/edit", index: "03", labelKey: "nav.step.edit", descKey: "nav.step.edit.desc" },
] as const;

// ── Project flow steps (shown when inside a project) ──────────

const projectSteps = [
  { segment: "upload", icon: Upload, labelKey: "nav.project.upload" },
  { segment: "analyze", icon: Search, labelKey: "nav.project.analyze" },
  { segment: "brief", icon: FileText, labelKey: "nav.project.brief" },
  { segment: "plan", icon: Film, labelKey: "nav.project.plan" },
  { segment: "diagnosis", icon: AlertTriangle, labelKey: "nav.project.diagnosis" },
  { segment: "generate", icon: Play, labelKey: "nav.project.generate" },
  { segment: "editor", icon: Scissors, labelKey: "nav.project.editor" },
] as const;

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useTranslation();
  const { status } = useWorkspace();
  const { activeProject } = useProject();
  const location = useLocation();

  const isProjectsPage = location.pathname === "/projects";
  const isLegacyRoute = ["/parse", "/imitate", "/edit"].some((r) =>
    location.pathname.startsWith(r),
  );
  const projectMatch = location.pathname.match(/^\/projects\/([^/]+)(?:\/(.+))?/);
  const projectId = projectMatch?.[1];
  const currentSegment = projectMatch?.[2] ?? "";

  // Find active step index
  const activeStepIndex = projectSteps.findIndex(
    (s) => s.segment === currentSegment,
  );
  const legacyActiveIndex = legacySteps.findIndex((s) =>
    location.pathname.startsWith(s.to),
  );

  return (
    <div className="app-root">
      <DynamicBackground />

      <header className="top-bar">
        <div className="top-bar-left">
          {/* macOS window controls — decorative dots, kept per request */}
          <div className="window-controls" aria-hidden="true">
            <div className="control-dot close"></div>
            <div className="control-dot minimize"></div>
            <div className="control-dot expand"></div>
          </div>
          <Sparkles size={16} className="brand-mark" aria-hidden="true" />
          <h1 className="app-title">{t("rail.title")}</h1>
        </div>

        {/* Center navigation */}
        {isProjectsPage ? (
          <nav className="step-wizard" aria-label="navigation">
            <NavLink
              to="/projects"
              className={({ isActive }) =>
                `step-item ${isActive ? "step-item--active" : ""}`
              }
            >
              <FolderOpen size={14} />
              <span className="step-text">
                <span className="step-label">{t("nav.projects")}</span>
              </span>
            </NavLink>
          </nav>
        ) : isLegacyRoute ? (
          <nav className="step-wizard" aria-label="workflow steps">
            {legacySteps.map((step, i) => (
              <NavLink
                key={step.to}
                to={step.to}
                className={({ isActive }) =>
                  `step-item ${isActive ? "step-item--active" : ""} ${
                    legacyActiveIndex > i ? "step-item--done" : ""
                  }`
                }
              >
                <span className="step-index">{step.index}</span>
                <span className="step-text">
                  <span className="step-label">{t(step.labelKey)}</span>
                  <span className="step-desc">{t(step.descKey)}</span>
                </span>
              </NavLink>
            ))}
          </nav>
        ) : projectId ? (
          <nav className="step-wizard project-steps" aria-label="project workflow">
            <span className="project-name-badge">
              {activeProject?.name ?? t("nav.project.default")}
            </span>
            {projectSteps.map((step, i) => {
              const StepIcon = step.icon;
              const isDone = i < activeStepIndex;
              const isActive = i === activeStepIndex;
              return (
                <NavLink
                  key={step.segment}
                  to={`/projects/${projectId}/${step.segment}`}
                  className={() =>
                    `step-item step-item--compact ${isActive ? "step-item--active" : ""} ${
                      isDone ? "step-item--done" : ""
                    }`
                  }
                >
                  <StepIcon size={13} aria-hidden="true" />
                  <span className="step-label">{t(step.labelKey)}</span>
                </NavLink>
              );
            })}
          </nav>
        ) : null}

        <div className="top-bar-right">
          <NavLink
            to="/projects"
            className={({ isActive }) =>
              `chrome-btn ${isActive ? "chrome-btn--active" : ""}`
            }
            aria-label={t("nav.projects")}
            title={t("nav.projects")}
            data-testid="projects-nav-link"
          >
            <FolderOpen size={16} />
          </NavLink>
          <NavLink
            to="/admin"
            className={({ isActive }) =>
              `chrome-btn ${isActive ? "chrome-btn--active" : ""}`
            }
            aria-label={t("admin.nav")}
            title={t("admin.nav")}
            data-testid="admin-nav-link"
          >
            <Settings size={16} />
          </NavLink>
          <div className="api-status" role="status">
            <Activity size={13} aria-hidden="true" />
            <span>{status}</span>
          </div>
          <button
            type="button"
            className="chrome-btn"
            onClick={toggleLocale}
            aria-label={t("common.locale.toggle")}
            title={t("common.locale.toggle")}
          >
            <Languages size={16} />
            <span className="chrome-btn-label">
              {locale === "zh" ? "中" : "EN"}
            </span>
          </button>
          <button
            type="button"
            className="chrome-btn"
            onClick={toggleTheme}
            aria-label={t("common.theme.toggle")}
            title={t("common.theme.toggle")}
          >
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      <main className="page-canvas">{children}</main>
    </div>
  );
}
