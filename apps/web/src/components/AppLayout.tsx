import { NavLink, useLocation } from "react-router-dom";
import { Sparkles, Moon, Sun, Languages, Activity, Settings } from "lucide-react";
import { DynamicBackground } from "./DynamicBackground";
import { useTheme } from "../contexts/ThemeContext";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";

const steps = [
  { to: "/parse", index: "01", labelKey: "nav.step.parse", descKey: "nav.step.parse.desc" },
  { to: "/imitate", index: "02", labelKey: "nav.step.imitate", descKey: "nav.step.imitate.desc" },
  { to: "/edit", index: "03", labelKey: "nav.step.edit", descKey: "nav.step.edit.desc" },
] as const;

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useTranslation();
  const { status } = useWorkspace();
  const location = useLocation();

  const activeIndex = steps.findIndex((s) =>
    location.pathname.startsWith(s.to),
  );

  return (
    <div className="app-root">
      <DynamicBackground />

      <header className="top-bar">
        <div className="top-bar-left">
          {/* macOS window controls — kept per request */}
          <div className="window-controls" aria-hidden="true">
            <div className="control-dot close"></div>
            <div className="control-dot minimize"></div>
            <div className="control-dot expand"></div>
          </div>
          <Sparkles size={16} className="brand-mark" aria-hidden="true" />
          <h1 className="app-title">{t("rail.title")}</h1>
        </div>

        <nav className="step-wizard" aria-label="workflow steps">
          {steps.map((step, i) => (
            <NavLink
              key={step.to}
              to={step.to}
              className={({ isActive }) =>
                `step-item ${isActive ? "step-item--active" : ""} ${
                  activeIndex > i ? "step-item--done" : ""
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

        <div className="top-bar-right">
          <NavLink
            to="/admin"
            className={({ isActive }) => `chrome-btn ${isActive ? "chrome-btn--active" : ""}`}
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
