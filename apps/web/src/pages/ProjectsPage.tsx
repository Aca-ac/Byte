import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus, FolderOpen, Clock, Film, Copy, Trash2,
  ArrowRight, Sparkles, MoreVertical, Pencil, Check, X,
  UserRound, LogOut,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useProject } from "../contexts/ProjectContext";
import { PROJECT_STATUS_CONFIG, type ProjectStatus } from "../types/project";

function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diff = now - then;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(iso).toLocaleDateString("zh-CN");
}

export function ProjectsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    username,
    isIdentityReady,
    isProtectedMode,
    isLoadingProjects,
    projectError,
    projects,
    setUsername,
    clearUsername,
    createProject,
    deleteProject,
    duplicateProject,
    updateProject,
    setActiveProjectId,
  } = useProject();
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [showContent, setShowContent] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [credentialInput, setCredentialInput] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setShowContent(true), 80);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    setUsernameInput(username ?? "");
  }, [username]);

  // Focus rename input when entering rename mode
  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpenId) return;
    function handleClick() { setMenuOpenId(null); }
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [menuOpenId]);

  function handleCreate() {
    const id = createProject(t("project.default.name"));
    setActiveProjectId(id);
    navigate(`/projects/${id}/upload`);
  }

  async function handleIdentitySubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (await setUsername(usernameInput, credentialInput)) setCredentialInput("");
  }

  function handleContinue(id: string) {
    if (renamingId === id) return; // Don't navigate while renaming
    setActiveProjectId(id);
    const project = projects.find((p) => p.id === id);
    if (!project) return;

    const statusRouteMap: Record<ProjectStatus, string> = {
      draft: "upload",
      uploaded: "analyze",
      analyzed: "brief",
      brief: "plan",
      diagnosis: "generate",
      "plan-ready": "diagnosis",
      generating: "generate",
      exported: "editor",
      failed: "upload",
    };
    navigate(`/projects/${id}/${statusRouteMap[project.status]}`);
  }

  function handleDuplicate(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const newId = duplicateProject(id);
    if (newId) setMenuOpenId(null);
  }

  function handleDelete(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    deleteProject(id);
    setMenuOpenId(null);
  }

  function startRename(id: string, currentName: string, e: React.MouseEvent) {
    e.stopPropagation();
    setRenamingId(id);
    setRenameValue(currentName);
    setMenuOpenId(null);
  }

  function confirmRename() {
    if (renamingId && renameValue.trim()) {
      updateProject(renamingId, { name: renameValue.trim() });
    }
    setRenamingId(null);
    setRenameValue("");
  }

  function cancelRename() {
    setRenamingId(null);
    setRenameValue("");
  }

  function handleRenameKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      confirmRename();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelRename();
    }
  }

  if (!isIdentityReady) {
    return (
      <div className={`page page--projects page--premium ${showContent ? "is-visible" : ""}`}>
        <section className="project-identity-gate" data-testid="project-identity-gate">
          <div className="identity-icon">
            <UserRound size={28} strokeWidth={1.5} />
          </div>
          <span className="page-kicker">{t("identity.hero.kicker")}</span>
          <h2 className="page-title">{t("identity.hero.title")}</h2>
          <p className="page-desc">{t("identity.hero.desc")}</p>
          <form className="identity-form" onSubmit={handleIdentitySubmit}>
            <label className="field-label" htmlFor="project-identity-input">
              {t("identity.username.label")}
            </label>
            <div className="identity-input-row">
              <input
                id="project-identity-input"
                data-testid="project-identity-input"
                className="identity-input"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder={t("identity.username.placeholder")}
                autoComplete="username"
                maxLength={64}
              />
              {isProtectedMode && (
                <>
                  <label className="field-label" htmlFor="project-credential-input">
                    {t("identity.credential.label")}
                  </label>
                  <input
                    id="project-credential-input"
                    data-testid="project-credential-input"
                    className="identity-input"
                    type="password"
                    value={credentialInput}
                    onChange={(event) => setCredentialInput(event.target.value)}
                    autoComplete="current-password"
                    maxLength={256}
                  />
                </>
              )}
              <button
                type="submit"
                className="btn-primary"
                disabled={
                  !usernameInput.trim() ||
                  isLoadingProjects ||
                  (isProtectedMode && !credentialInput.trim())
                }
              >
                {isLoadingProjects ? t("projects.loading") : t("identity.submit")}
              </button>
            </div>
          </form>
          {projectError && (
            <p className="project-error" data-testid="project-error">
              {projectError}
            </p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className={`page page--projects page--premium ${showContent ? "is-visible" : ""}`}>
      <header className="premium-hero">
        <span className="page-kicker">{t("projects.hero.kicker")}</span>
        <h2 className="page-title">{t("projects.hero.title")}</h2>
        <p className="page-desc">{t("projects.hero.desc")}</p>
      </header>

      <div className="projects-toolbar">
        <div className="projects-user" data-testid="active-project-username">
          <UserRound size={14} />
          <span>{username}</span>
          <button type="button" className="btn-text" onClick={clearUsername}>
            <LogOut size={13} />
            {t("identity.switch")}
          </button>
        </div>
        <button type="button" className="btn-primary" onClick={handleCreate}>
          <Plus size={16} />
          {t("projects.create")}
        </button>
      </div>

      {projectError && (
        <div className="projects-error" data-testid="project-error">
          {t("projects.error")}: {projectError}
        </div>
      )}

      {isLoadingProjects ? (
        <div className="projects-empty" data-testid="projects-loading">
          <div className="empty-illustration">
            <FolderOpen size={48} strokeWidth={1} />
          </div>
          <h3 className="empty-title">{t("projects.loading")}</h3>
        </div>
      ) : projects.length === 0 ? (
        <div className="projects-empty" data-testid="projects-empty">
          <div className="empty-illustration">
            <FolderOpen size={48} strokeWidth={1} />
          </div>
          <h3 className="empty-title">{t("projects.empty.title")}</h3>
          <p className="empty-desc">{t("projects.empty.desc")}</p>
          <button type="button" className="btn-primary" onClick={handleCreate}>
            <Sparkles size={16} />
            {t("projects.empty.cta")}
          </button>
        </div>
      ) : (
        <div className="project-grid" data-testid="project-grid">
          {projects.map((project) => {
            const statusConfig = PROJECT_STATUS_CONFIG[project.status];
            const isRenaming = renamingId === project.id;
            return (
              <article
                key={project.id}
                className={`project-card ${isRenaming ? "project-card--renaming" : ""}`}
                data-testid="project-card"
                onClick={() => handleContinue(project.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleContinue(project.id);
                  }
                }}
              >
                <div className="project-card-header">
                  <div className="project-card-cover">
                    <Film size={24} strokeWidth={1} />
                  </div>
                  <div className="project-card-actions">
                    <button
                      type="button"
                      className="icon-button icon-button--sm"
                      aria-label={t("common.more")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpenId(menuOpenId === project.id ? null : project.id);
                      }}
                    >
                      <MoreVertical size={14} />
                    </button>
                    {menuOpenId === project.id && (
                      <div className="project-context-menu" data-testid="project-menu">
                        <button
                          type="button"
                          className="context-menu-item"
                          onClick={(e) => startRename(project.id, project.name, e)}
                        >
                          <Pencil size={13} />
                          {t("projects.rename")}
                        </button>
                        <button
                          type="button"
                          className="context-menu-item"
                          onClick={(e) => handleDuplicate(project.id, e)}
                        >
                          <Copy size={13} />
                          {t("projects.duplicate")}
                        </button>
                        <button
                          type="button"
                          className="context-menu-item context-menu-item--danger"
                          onClick={(e) => handleDelete(project.id, e)}
                        >
                          <Trash2 size={13} />
                          {t("projects.delete")}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="project-card-body">
                  {isRenaming ? (
                    <div className="project-rename-row" onClick={(e) => e.stopPropagation()}>
                      <input
                        ref={renameInputRef}
                        className="project-rename-input"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={handleRenameKeyDown}
                        onBlur={confirmRename}
                        maxLength={50}
                        data-testid="project-rename-input"
                      />
                      <button
                        type="button"
                        className="project-rename-confirm"
                        onMouseDown={(e) => { e.preventDefault(); confirmRename(); }}
                        aria-label={t("common.confirm")}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="project-rename-cancel"
                        onMouseDown={(e) => { e.preventDefault(); cancelRename(); }}
                        aria-label={t("common.cancel")}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <h3
                      className="project-card-name"
                      onDoubleClick={(e) => startRename(project.id, project.name, e)}
                      title={t("projects.rename.hint")}
                    >
                      {project.name}
                    </h3>
                  )}
                  {project.referenceVideoName && (
                    <span className="project-card-video-name">
                      <Film size={11} />
                      {project.referenceVideoName}
                    </span>
                  )}
                </div>

                <div className="project-card-footer">
                  <span className={`project-status-tag ${statusConfig.className}`}>
                    {t(statusConfig.labelKey)}
                  </span>
                  {project.materialCoverage && (
                    <span className="project-card-coverage">
                      {t("projects.coverage")} {project.materialCoverage}
                    </span>
                  )}
                  <span className="project-card-time">
                    <Clock size={11} />
                    {formatRelativeTime(project.updatedAt)}
                  </span>
                </div>

                <div className="project-card-action">
                  <ArrowRight size={14} />
                  {t("projects.continue")}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
