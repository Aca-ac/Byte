import { useState, useCallback, type FormEvent } from "react";
import {
  Shield,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Plug,
  Save,
  Brain,
  Cpu,
  Video,
  FileText,
  Globe,
} from "lucide-react";
import type { PromptTemplate } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";
import {
  fetchAdminConfig,
  fetchAdminPrompts,
  createAdminPromptVersion,
  activateAdminPromptVersion,
  rollbackAdminPrompt,
  updateMiMoConfig,
  updateDeepSeekConfig,
  updateSeedanceConfig,
  updatePublicBaseUrl,
  testConnection,
  type AdminAiConfig,
  type AdminMiMoConfig,
  type AdminDeepSeekConfig,
  type AdminSeedanceConfig,
  type TestConnectionResult,
} from "../api/client";

// ── Session token storage (not model keys) ──────────────────────────
// Only the admin token is stored in sessionStorage.
// Model API keys are NEVER persisted in the browser.

function getStoredToken(): string {
  try {
    return sessionStorage.getItem("bod-admin-token") ?? "";
  } catch {
    return "";
  }
}

function storeToken(token: string): void {
  try {
    sessionStorage.setItem("bod-admin-token", token);
  } catch {
    // ignore
  }
}

// ── Provider card state ─────────────────────────────────────────────

type ProviderName = "mimo" | "deepseek" | "seedance";

interface ProviderTestState {
  loading: boolean;
  result: TestConnectionResult | null;
}

const defaultTestState: ProviderTestState = { loading: false, result: null };

function activePromptVersion(template: PromptTemplate | undefined) {
  return template?.versions.find((version) => version.isActive)
    ?? template?.versions.find((version) => version.version === template.activeVersion)
    ?? template?.versions[0];
}

// ── Component ───────────────────────────────────────────────────────

export function AdminPage() {
  const { t } = useTranslation();

  const providerDisplayName = useCallback(
    (provider: string) => {
      if (provider === "mimo") return t("admin.provider.mimo");
      if (provider === "deepseek") return t("admin.provider.deepseek");
      if (provider === "seedance") return t("admin.provider.seedance");
      return t("admin.provider.deepseek");
    },
    [t],
  );

  const sanitizeProviderDisplayText = useCallback(
    (value: string) =>
      value
        .replace(/\bMiMo\b/gi, t("admin.provider.mimo"))
        .replace(/\bmimo\b/gi, t("admin.provider.mimo"))
        .replace(/\bDeepSeek\b/gi, t("admin.provider.deepseek"))
        .replace(/\bdeepseek\b/gi, t("admin.provider.deepseek"))
        .replace(/\bSeedance\b/gi, t("admin.provider.seedance"))
        .replace(/\bseedance\b/gi, t("admin.provider.seedance"))
        .replace(/\bRemotion\b/gi, t("generate.badge.fallback")),
    [t],
  );

  // Token gate
  const [tokenInput, setTokenInput] = useState(getStoredToken);
  const [adminToken, setAdminToken] = useState(getStoredToken);
  const [tokenError, setTokenError] = useState(false);

  // Config state
  const [config, setConfig] = useState<AdminAiConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Per-provider form state (apiKey is the user's new input, NOT the masked value)
  const [mimoForm, setMiMoForm] = useState<Partial<AdminMiMoConfig>>({});
  const [deepseekForm, setDeepSeekForm] = useState<Partial<AdminDeepSeekConfig>>({});
  const [seedanceForm, setSeedanceForm] = useState<Partial<AdminSeedanceConfig>>({});

  // Per-provider API key input (separate from form to track "user entered new key")
  const [mimoKeyInput, setMiMoKeyInput] = useState("");
  const [deepseekKeyInput, setDeepSeekKeyInput] = useState("");
  const [seedanceKeyInput, setSeedanceKeyInput] = useState("");
  const [publicBaseUrlInput, setPublicBaseUrlInput] = useState("");
  const [publicBaseUrlSaveState, setPublicBaseUrlSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  // Save/test states
  const [mimoSaveState, setMiMoSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [deepseekSaveState, setDeepSeekSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [seedanceSaveState, setSeedanceSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [mimoTest, setMiMoTest] = useState<ProviderTestState>(defaultTestState);
  const [deepseekTest, setDeepSeekTest] = useState<ProviderTestState>(defaultTestState);
  const [seedanceTest, setSeedanceTest] = useState<ProviderTestState>(defaultTestState);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Prompt template management
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [selectedPromptId, setSelectedPromptId] = useState("");
  const [promptLoading, setPromptLoading] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [promptSaveState, setPromptSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [promptSystem, setPromptSystem] = useState("");
  const [promptUser, setPromptUser] = useState("");
  const [promptChangelog, setPromptChangelog] = useState("");

  const selectedPrompt = promptTemplates.find((template) => template.id === selectedPromptId);
  const selectedActiveVersion = activePromptVersion(selectedPrompt);

  const syncPromptEditor = useCallback((template: PromptTemplate | undefined) => {
    const version = activePromptVersion(template);
    setPromptSystem(version?.systemPrompt ?? "");
    setPromptUser(version?.userPromptTemplate ?? "");
    setPromptChangelog("");
  }, []);

  const applyPromptTemplate = useCallback((template: PromptTemplate) => {
    setPromptTemplates((prev) =>
      prev.some((item) => item.id === template.id)
        ? prev.map((item) => (item.id === template.id ? template : item))
        : [...prev, template],
    );
    setSelectedPromptId(template.id);
    syncPromptEditor(template);
  }, [syncPromptEditor]);

  // ── Unlock / fetch config ─────────────────────────────────────────

  const handleUnlock = useCallback(async () => {
    if (!tokenInput.trim()) return;
    setTokenError(false);
    setLoadError(null);
    setPromptError(null);
    setLoading(true);
    setPromptLoading(true);

    try {
      const data = await fetchAdminConfig(tokenInput.trim());
      setConfig(data);
      setAdminToken(tokenInput.trim());
      storeToken(tokenInput.trim());

      // Initialize form state from fetched config (but NOT the API key)
      setMiMoForm({
        baseUrl: data.mimo.baseUrl,
        model: data.mimo.model,
        fps: data.mimo.fps,
        mediaResolution: data.mimo.mediaResolution,
      });
      setDeepSeekForm({
        baseUrl: data.deepseek.baseUrl,
        model: data.deepseek.model,
      });
      setSeedanceForm({
        baseUrl: data.seedance.baseUrl,
        model: data.seedance.model,
        duration: data.seedance.duration,
        ratio: data.seedance.ratio,
        quality: data.seedance.quality,
        cameraFixed: data.seedance.cameraFixed,
        watermark: data.seedance.watermark,
      });
      setPublicBaseUrlInput(data.publicBaseUrl);

      // Clear key inputs on fresh unlock
      setMiMoKeyInput("");
      setDeepSeekKeyInput("");
      setSeedanceKeyInput("");

      try {
        const promptData = await fetchAdminPrompts(tokenInput.trim());
        setPromptTemplates(promptData.templates);
        const firstTemplate = promptData.templates[0];
        setSelectedPromptId(firstTemplate?.id ?? "");
        syncPromptEditor(firstTemplate);
      } catch (err) {
        const msg = err instanceof Error ? err.message : t("admin.prompt.error.load");
        setPromptError(msg);
        setPromptTemplates([]);
        syncPromptEditor(undefined);
      }
    } catch {
      setTokenError(true);
      setConfig(null);
    } finally {
      setLoading(false);
      setPromptLoading(false);
    }
  }, [syncPromptEditor, t, tokenInput]);

  async function handleSavePublicBaseUrl(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setPublicBaseUrlSaveState("saving");
    try {
      const result = await updatePublicBaseUrl(adminToken, publicBaseUrlInput);
      setConfig((prev) =>
        prev ? { ...prev, publicBaseUrl: result.publicBaseUrl } : prev,
      );
      setPublicBaseUrlInput(result.publicBaseUrl);
      setPublicBaseUrlSaveState("saved");
      setTimeout(() => setPublicBaseUrlSaveState("idle"), 2000);
    } catch (err) {
      setPublicBaseUrlSaveState("error");
      const msg = err instanceof Error ? err.message : t("admin.error.save");
      setSaveError(msg);
    }
  }

  // ── Save provider config ──────────────────────────────────────────

  async function handleSaveProvider(provider: ProviderName) {
    setSaveError(null);
    const setSaveState =
      provider === "mimo" ? setMiMoSaveState :
      provider === "deepseek" ? setDeepSeekSaveState :
      setSeedanceSaveState;

    setSaveState("saving");

    try {
      if (provider === "mimo") {
        const result = await updateMiMoConfig(adminToken, {
          ...mimoForm,
          apiKey: mimoKeyInput || undefined,
        } as Omit<AdminMiMoConfig, "apiKey"> & { apiKey?: string });
        setConfig((prev) => prev ? { ...prev, mimo: result } : prev);
      } else if (provider === "deepseek") {
        const result = await updateDeepSeekConfig(adminToken, {
          ...deepseekForm,
          apiKey: deepseekKeyInput || undefined,
        } as Omit<AdminDeepSeekConfig, "apiKey"> & { apiKey?: string });
        setConfig((prev) => prev ? { ...prev, deepseek: result } : prev);
      } else {
        const result = await updateSeedanceConfig(adminToken, {
          ...seedanceForm,
          apiKey: seedanceKeyInput || undefined,
        } as Omit<AdminSeedanceConfig, "apiKey"> & { apiKey?: string });
        setConfig((prev) => prev ? { ...prev, seedance: result } : prev);
      }

      // Clear key input after successful save
      if (provider === "mimo") setMiMoKeyInput("");
      if (provider === "deepseek") setDeepSeekKeyInput("");
      if (provider === "seedance") setSeedanceKeyInput("");

      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 2000);
    } catch (err) {
      setSaveState("error");
      const msg = err instanceof Error ? err.message : t("admin.error.save");
      setSaveError(msg);
    }
  }

  // ── Test connection ───────────────────────────────────────────────

  async function handleTestConnection(provider: ProviderName) {
    const setTest =
      provider === "mimo" ? setMiMoTest :
      provider === "deepseek" ? setDeepSeekTest :
      setSeedanceTest;

    setTest({ loading: true, result: null });

    try {
      const response = await testConnection(adminToken, provider);
      const result = response[provider];
      setTest({
        loading: false,
        result: result
          ? { ...result, message: sanitizeProviderDisplayText(result.message) }
          : null,
      });
    } catch {
      setTest({ loading: false, result: { ok: false, message: t("admin.test.failed") } });
    }
  }

  async function handleSavePromptVersion() {
    if (!selectedPrompt) return;
    setPromptError(null);
    setPromptSaveState("saving");
    try {
      const response = await createAdminPromptVersion(adminToken, selectedPrompt.id, {
        systemPrompt: promptSystem,
        userPromptTemplate: promptUser,
        changelog: promptChangelog || "Admin prompt update",
      });
      applyPromptTemplate(response.template);
      setPromptSaveState("saved");
      setTimeout(() => setPromptSaveState("idle"), 2000);
    } catch (err) {
      setPromptSaveState("error");
      const msg = err instanceof Error ? err.message : t("admin.prompt.error.save");
      setPromptError(msg);
    }
  }

  async function handleActivatePromptVersion(version: string) {
    if (!selectedPrompt) return;
    setPromptError(null);
    setPromptSaveState("saving");
    try {
      const response = await activateAdminPromptVersion(adminToken, selectedPrompt.id, version);
      applyPromptTemplate(response.template);
      setPromptSaveState("saved");
      setTimeout(() => setPromptSaveState("idle"), 2000);
    } catch (err) {
      setPromptSaveState("error");
      const msg = err instanceof Error ? err.message : t("admin.prompt.error.save");
      setPromptError(msg);
    }
  }

  async function handleRollbackPrompt() {
    if (!selectedPrompt) return;
    setPromptError(null);
    setPromptSaveState("saving");
    try {
      const response = await rollbackAdminPrompt(adminToken, selectedPrompt.id);
      applyPromptTemplate(response.template);
      setPromptSaveState("saved");
      setTimeout(() => setPromptSaveState("idle"), 2000);
    } catch (err) {
      setPromptSaveState("error");
      const msg = err instanceof Error ? err.message : t("admin.prompt.error.save");
      setPromptError(msg);
    }
  }

  // ── Render: token gate ────────────────────────────────────────────

  if (!config) {
    return (
      <div className="page page--admin">
        <header className="page-hero">
          <span className="page-kicker">ADMIN</span>
          <h2 className="page-title">{t("admin.title")}</h2>
          <p className="page-desc">{t("admin.desc")}</p>
        </header>

        <div className="admin-token-gate" data-testid="admin-token-gate">
          <div className="admin-token-card">
            <Lock size={32} className="admin-token-icon" />
            <div className="admin-token-field">
              <label htmlFor="admin-token">{t("admin.token.label")}</label>
              <input
                id="admin-token"
                type="password"
                className="admin-input"
                placeholder={t("admin.token.placeholder")}
                value={tokenInput}
                onChange={(e) => {
                  setTokenInput(e.target.value);
                  setTokenError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleUnlock();
                }}
                data-testid="admin-token-input"
              />
            </div>
            <button
              type="button"
              className="btn-primary admin-unlock-btn"
              onClick={handleUnlock}
              disabled={loading || !tokenInput.trim()}
              data-testid="admin-unlock-btn"
            >
              {loading ? <Loader2 size={14} className="spin-icon" /> : <Shield size={14} />}
              {loading ? t("admin.loading") : t("admin.token.unlock")}
            </button>
            {tokenError && (
              <div className="admin-error" data-testid="admin-token-error">
                <AlertTriangle size={14} />
                <span>{t("admin.token.invalid")}</span>
              </div>
            )}
            {loadError && (
              <div className="admin-error">
                <AlertTriangle size={14} />
                <span>{loadError}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Render: admin dashboard ───────────────────────────────────────

  return (
    <div className="page page--admin">
      <header className="page-hero">
        <span className="page-kicker">ADMIN</span>
        <h2 className="page-title">{t("admin.title")}</h2>
        <p className="page-desc">{t("admin.desc")}</p>
      </header>

      {saveError && (
        <div className="admin-error admin-error--banner" data-testid="admin-save-error">
          <AlertTriangle size={14} />
          <span>{saveError}</span>
        </div>
      )}

      <section className="admin-provider-card" data-testid="admin-public-base-url">
        <div className="panel-heading">
          <Globe size={18} />
          <div>
            <span className="panel-kicker">SERVER</span>
            <h2>{t("admin.server.title")}</h2>
          </div>
        </div>
        <p className="admin-field-hint admin-server-desc">{t("admin.server.desc")}</p>
        <form className="admin-provider-form" onSubmit={handleSavePublicBaseUrl}>
          <TextField
            label={t("admin.field.publicBaseUrl")}
            value={publicBaseUrlInput}
            onChange={setPublicBaseUrlInput}
            placeholder="https://vincentt.xyz"
          />
          <div className="admin-provider-actions">
            <button
              type="submit"
              className="btn-primary"
              disabled={publicBaseUrlSaveState === "saving"}
              data-testid="admin-public-base-url-save"
            >
              {publicBaseUrlSaveState === "saving" ? (
                <Loader2 size={14} className="spin-icon" />
              ) : (
                <Save size={14} />
              )}
              {publicBaseUrlSaveState === "saved"
                ? t("admin.save.success")
                : t("admin.save")}
            </button>
          </div>
        </form>
      </section>

      <div className="admin-providers">
        <ProviderCard
          provider="mimo"
          icon={<Cpu size={18} />}
          title={t("admin.provider.mimo")}
          config={config.mimo}
          form={mimoForm}
          onFormChange={(patch) => setMiMoForm((prev) => ({ ...prev, ...patch }))}
          keyInput={mimoKeyInput}
          onKeyInputChange={setMiMoKeyInput}
          saveState={mimoSaveState}
          testState={mimoTest}
          onSave={() => handleSaveProvider("mimo")}
          onTest={() => handleTestConnection("mimo")}
          extraFields={
            <>
              <NumberField
                label={t("admin.field.fps")}
                value={mimoForm.fps ?? config.mimo.fps}
                onChange={(v) => setMiMoForm((prev) => ({ ...prev, fps: v }))}
              />
              <TextField
                label={t("admin.field.mediaResolution")}
                value={mimoForm.mediaResolution ?? config.mimo.mediaResolution}
                onChange={(v) => setMiMoForm((prev) => ({ ...prev, mediaResolution: v }))}
              />
            </>
          }
        />

        <ProviderCard
          provider="deepseek"
          icon={<Brain size={18} />}
          title={t("admin.provider.deepseek")}
          config={config.deepseek}
          form={deepseekForm}
          onFormChange={(patch) => setDeepSeekForm((prev) => ({ ...prev, ...patch }))}
          keyInput={deepseekKeyInput}
          onKeyInputChange={setDeepSeekKeyInput}
          saveState={deepseekSaveState}
          testState={deepseekTest}
          onSave={() => handleSaveProvider("deepseek")}
          onTest={() => handleTestConnection("deepseek")}
        />

        <ProviderCard
          provider="seedance"
          icon={<Video size={18} />}
          title={t("admin.provider.seedance")}
          config={config.seedance}
          form={seedanceForm}
          onFormChange={(patch) => setSeedanceForm((prev) => ({ ...prev, ...patch }))}
          keyInput={seedanceKeyInput}
          onKeyInputChange={setSeedanceKeyInput}
          saveState={seedanceSaveState}
          testState={seedanceTest}
          onSave={() => handleSaveProvider("seedance")}
          onTest={() => handleTestConnection("seedance")}
          extraFields={
            <>
              <NumberField
                label={t("admin.field.duration")}
                value={seedanceForm.duration ?? config.seedance.duration}
                onChange={(v) => setSeedanceForm((prev) => ({ ...prev, duration: v }))}
              />
              <TextField
                label={t("admin.field.ratio")}
                value={seedanceForm.ratio ?? config.seedance.ratio}
                onChange={(v) => setSeedanceForm((prev) => ({ ...prev, ratio: v }))}
              />
              <SelectField
                label={t("admin.field.quality")}
                value={seedanceForm.quality ?? config.seedance.quality}
                options={["low", "medium", "high"]}
                onChange={(v) => setSeedanceForm((prev) => ({ ...prev, quality: v as "low" | "medium" | "high" }))}
              />
              <CheckboxField
                label={t("admin.field.cameraFixed")}
                checked={seedanceForm.cameraFixed ?? config.seedance.cameraFixed}
                onChange={(v) => setSeedanceForm((prev) => ({ ...prev, cameraFixed: v }))}
              />
              <CheckboxField
                label={t("admin.field.watermark")}
                checked={seedanceForm.watermark ?? config.seedance.watermark}
                onChange={(v) => setSeedanceForm((prev) => ({ ...prev, watermark: v }))}
              />
            </>
          }
        />
      </div>

      {/* Prompt templates section — disabled until #44 */}
      <section className="admin-prompt-section" data-testid="admin-prompt-section">
        <div className="panel-heading">
          <FileText size={18} aria-hidden="true" />
          <div>
            <span className="panel-kicker">PROMPT</span>
            <h2>{t("admin.prompt.title")}</h2>
          </div>
          <span className="panel-badge">{selectedActiveVersion?.version ?? t("admin.prompt.status")}</span>
        </div>
        <div className="admin-prompt-body">
          <p className="admin-prompt-desc">{t("admin.prompt.desc")}</p>
          {promptError && (
            <div className="admin-error" data-testid="admin-prompt-error">
              <AlertTriangle size={14} />
              <span>{promptError}</span>
            </div>
          )}
          {promptLoading ? (
            <div className="admin-prompt-loading">
              <Loader2 size={14} className="spin-icon" />
              <span>{t("admin.prompt.loading")}</span>
            </div>
          ) : (
            <div className="admin-prompt-grid">
              <div className="admin-prompt-list">
                {promptTemplates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className={`admin-prompt-item${template.id === selectedPromptId ? " is-active" : ""}`}
                    onClick={() => {
                      setSelectedPromptId(template.id);
                      syncPromptEditor(template);
                    }}
                  >
                    <strong>{sanitizeProviderDisplayText(template.name)}</strong>
                    <span>{providerDisplayName(template.provider)} / {template.step}</span>
                    <em>{template.activeVersion}</em>
                  </button>
                ))}
              </div>

              {selectedPrompt && (
                <div className="admin-prompt-editor">
                  <div className="admin-prompt-meta">
                    <span>{selectedPrompt.inputSchema}</span>
                    <span>{selectedPrompt.outputSchema}</span>
                  </div>
                  <label className="admin-field">
                    <span>{t("admin.prompt.system")}</span>
                    <textarea
                      className="admin-input admin-textarea"
                      value={promptSystem}
                      onChange={(e) => setPromptSystem(e.target.value)}
                      data-testid="admin-prompt-system"
                    />
                  </label>
                  <label className="admin-field">
                    <span>{t("admin.prompt.user")}</span>
                    <textarea
                      className="admin-input admin-textarea"
                      value={promptUser}
                      onChange={(e) => setPromptUser(e.target.value)}
                      data-testid="admin-prompt-user"
                    />
                  </label>
                  <label className="admin-field">
                    <span>{t("admin.prompt.changelog")}</span>
                    <input
                      className="admin-input"
                      value={promptChangelog}
                      onChange={(e) => setPromptChangelog(e.target.value)}
                      data-testid="admin-prompt-changelog"
                    />
                  </label>

                  <div className="admin-actions">
                    <button
                      type="button"
                      className="btn-primary admin-save-btn"
                      onClick={handleSavePromptVersion}
                      disabled={promptSaveState === "saving" || !promptSystem.trim() || !promptUser.trim()}
                      data-testid="admin-prompt-save-version"
                    >
                      {promptSaveState === "saving" ? <Loader2 size={14} className="spin-icon" /> : <Save size={14} />}
                      {t("admin.prompt.save")}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleRollbackPrompt}
                      disabled={promptSaveState === "saving" || selectedPrompt.versions.length < 2}
                      data-testid="admin-prompt-rollback"
                    >
                      {t("admin.prompt.rollback")}
                    </button>
                  </div>

                  <div className="admin-prompt-versions">
                    {selectedPrompt.versions.map((version) => (
                      <button
                        key={version.version}
                        type="button"
                        className={`admin-prompt-version${version.isActive ? " is-active" : ""}`}
                        onClick={() => handleActivatePromptVersion(version.version)}
                        disabled={version.isActive || promptSaveState === "saving"}
                        data-testid={`admin-prompt-activate-${version.version}`}
                      >
                        <strong>{version.version}</strong>
                        <span>{version.isActive ? t("admin.prompt.active") : t("admin.prompt.activate")}</span>
                        <em>{sanitizeProviderDisplayText(version.changelog)}</em>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────────────

interface ProviderCardProps {
  provider: ProviderName;
  icon: React.ReactNode;
  title: string;
  config: AdminMiMoConfig | AdminDeepSeekConfig | AdminSeedanceConfig;
  form: Partial<AdminMiMoConfig | AdminDeepSeekConfig | AdminSeedanceConfig>;
  onFormChange: (patch: Record<string, unknown>) => void;
  keyInput: string;
  onKeyInputChange: (value: string) => void;
  saveState: "idle" | "saving" | "saved" | "error";
  testState: ProviderTestState;
  onSave: () => void;
  onTest: () => void;
  extraFields?: React.ReactNode;
}

function ProviderCard({
  provider,
  icon,
  title,
  config,
  form,
  onFormChange,
  keyInput,
  onKeyInputChange,
  saveState,
  testState,
  onSave,
  onTest,
  extraFields,
}: ProviderCardProps) {
  const { t } = useTranslation();
  const maskedKey = config.apiKey;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave();
  }

  return (
    <section className="admin-provider-card" data-testid={`admin-provider-${provider}`}>
      <div className="panel-heading">
        {icon}
        <div>
          <span className="panel-kicker">PROVIDER</span>
          <h2>{title}</h2>
        </div>
      </div>

      <form className="admin-provider-form" onSubmit={handleSubmit}>
        <TextField
          label={t("admin.field.baseUrl")}
          value={form.baseUrl ?? config.baseUrl}
          onChange={(v) => onFormChange({ baseUrl: v })}
        />

        <div className="admin-field">
          <label>{t("admin.field.apiKey")}</label>
          {maskedKey && (
            <span className="admin-key-masked" data-testid="admin-masked-key">
              {t("admin.field.apiKey.masked")}: {maskedKey}
            </span>
          )}
          <input
            type="password"
            className="admin-input"
            placeholder={t("admin.field.apiKey.hint")}
            value={keyInput}
            onChange={(e) => onKeyInputChange(e.target.value)}
            autoComplete="off"
            data-testid={`admin-key-input-${provider}`}
          />
          <span className="admin-field-hint">{t("admin.field.apiKey.hint")}</span>
        </div>

        <TextField
          label={t("admin.field.model")}
          value={form.model ?? config.model}
          onChange={(v) => onFormChange({ model: v })}
        />

        {extraFields}

        <div className="admin-actions">
          <button
            type="submit"
            className="btn-primary admin-save-btn"
            disabled={saveState === "saving"}
            data-testid={`admin-save-${provider}`}
          >
            {saveState === "saving" ? (
              <Loader2 size={14} className="spin-icon" />
            ) : saveState === "saved" ? (
              <CheckCircle2 size={14} />
            ) : (
              <Save size={14} />
            )}
            {saveState === "saved" ? t("admin.save.success") : t("admin.save")}
          </button>

          <button
            type="button"
            className="btn-secondary admin-test-btn"
            onClick={onTest}
            disabled={testState.loading}
            data-testid={`admin-test-${provider}`}
          >
            {testState.loading ? (
              <Loader2 size={14} className="spin-icon" />
            ) : (
              <Plug size={14} />
            )}
            {testState.loading ? t("admin.test.loading") : t("admin.test")}
          </button>
        </div>

        {testState.result && (
          <div
            className={`admin-test-result ${testState.result.ok ? "admin-test-result--ok" : "admin-test-result--fail"}`}
            data-testid="admin-test-result"
          >
            {testState.result.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
            <span>{testState.result.message}</span>
          </div>
        )}
      </form>
    </section>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="admin-field">
      <label>{label}</label>
      <input
        type="text"
        className="admin-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="admin-field">
      <label>{label}</label>
      <input
        type="number"
        className="admin-input"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="admin-field">
      <label>{label}</label>
      <select
        className="admin-input admin-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="admin-field admin-checkbox-field">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
