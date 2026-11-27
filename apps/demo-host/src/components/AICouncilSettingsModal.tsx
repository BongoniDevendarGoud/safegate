import React, { useState } from "react";
import {
  AICouncilKeyConfig,
  DEFAULT_AI_COUNCIL_CONFIG,
  loadAICouncilConfig,
  saveAICouncilConfig,
} from "../utils/aiCouncilClient";

interface AICouncilSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (config: AICouncilKeyConfig) => void;
}

export const AICouncilSettingsModal: React.FC<AICouncilSettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [config, setConfig] = useState<AICouncilKeyConfig>(loadAICouncilConfig);
  const [testStatus, setTestStatus] = useState<Record<string, { status: "testing" | "ok" | "err"; msg?: string }>>({});
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSave = () => {
    saveAICouncilConfig(config);
    setSaveSuccessMsg("AI Council configuration saved successfully to local browser storage!");
    setTimeout(() => setSaveSuccessMsg(null), 3000);
    if (onSaved) onSaved(config);
  };

  const handleReset = () => {
    setConfig(DEFAULT_AI_COUNCIL_CONFIG);
    saveAICouncilConfig(DEFAULT_AI_COUNCIL_CONFIG);
    setSaveSuccessMsg("Reset to default provided API keys.");
    setTimeout(() => setSaveSuccessMsg(null), 3000);
    if (onSaved) onSaved(DEFAULT_AI_COUNCIL_CONFIG);
  };

  const testAgent = async (agentId: "gemini" | "claude" | "openrouter" | "nvidia" | "zai") => {
    setTestStatus((prev) => ({ ...prev, [agentId]: { status: "testing" } }));
    try {
      if (agentId === "gemini") {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${config.geminiKey}`
        );
        if (res.ok) {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "ok", msg: "HTTP 200 - Gemini Connected" } }));
        } else {
          setTestStatus((prev) => ({
            ...prev,
            [agentId]: { status: "err", msg: `HTTP ${res.status}: Key rejected or invalid` },
          }));
        }
      } else if (agentId === "claude") {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": config.claudeKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "claude-3-haiku-20240307",
            max_tokens: 5,
            messages: [{ role: "user", content: "ping" }],
          }),
        });
        if (res.ok) {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "ok", msg: "HTTP 200 - Claude Connected" } }));
        } else {
          const err = await res.json().catch(() => ({}));
          const errMsg = err?.error?.message || `HTTP ${res.status}`;
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "err", msg: errMsg } }));
        }
      } else if (agentId === "openrouter") {
        const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
          headers: { Authorization: `Bearer ${config.openRouterKey}` },
        });
        if (res.ok) {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "ok", msg: "HTTP 200 - OpenRouter Connected" } }));
        } else {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "err", msg: `HTTP ${res.status}: Auth failed` } }));
        }
      } else if (agentId === "nvidia") {
        const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
          headers: { Authorization: `Bearer ${config.nvidiaKey}` },
        });
        if (res.ok) {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "ok", msg: "HTTP 200 - NVIDIA NIM Connected" } }));
        } else {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "err", msg: `HTTP ${res.status}: NIM failed` } }));
        }
      } else if (agentId === "zai") {
        const isZhipu = config.zaiKey.includes(".");
        const url = isZhipu
          ? "https://open.bigmodel.cn/api/paas/v4/chat/completions"
          : "https://api.x.ai/v1/chat/completions";
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.zaiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: isZhipu ? "glm-4-flash" : "grok-vision-beta",
            messages: [{ role: "user", content: "ping" }],
          }),
        });
        if (res.ok) {
          setTestStatus((prev) => ({
            ...prev,
            [agentId]: { status: "ok", msg: `HTTP 200 - ${isZhipu ? "Z.ai GLM-4V" : "xAI"} Connected` },
          }));
        } else {
          setTestStatus((prev) => ({ ...prev, [agentId]: { status: "err", msg: `HTTP ${res.status}: Auth error` } }));
        }
      }
    } catch (e: any) {
      setTestStatus((prev) => ({
        ...prev,
        [agentId]: { status: "err", msg: `Connection failed: ${e.message || "Network error"}` },
      }));
    }
  };

  const agents = [
    {
      id: "gemini" as const,
      name: "Google Gemini Multimodal Vision",
      icon: "🔷",
      keyField: "geminiKey" as const,
      modelField: "geminiModel" as const,
      enabledField: "geminiEnabled" as const,
      models: ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-1.5-pro"],
      description: "Fast diffusion texture, high-frequency checkerboard, and facial artifact analysis.",
    },
    {
      id: "claude" as const,
      name: "Anthropic Claude Vision",
      icon: "🟣",
      keyField: "claudeKey" as const,
      modelField: "claudeModel" as const,
      enabledField: "claudeEnabled" as const,
      models: ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307", "claude-3-opus-20240229"],
      description: "Fine-grained semantic scrutiny, boundary inconsistencies, and subtle facial landmark tracking.",
    },
    {
      id: "openrouter" as const,
      name: "OpenRouter Multi-Model Consortium",
      icon: "🟧",
      keyField: "openRouterKey" as const,
      modelField: "openRouterModel" as const,
      enabledField: "openRouterEnabled" as const,
      models: ["meta-llama/llama-3.2-11b-vision-instruct", "qwen/qwen-2-vl-72b-instruct", "google/gemini-flash-1.5"],
      description: "Aggregated open-weights vision models providing decentralized adversarial verification.",
    },
    {
      id: "nvidia" as const,
      name: "NVIDIA NIM Visual Intelligence",
      icon: "🟢",
      keyField: "nvidiaKey" as const,
      modelField: "nvidiaModel" as const,
      enabledField: "nvidiaEnabled" as const,
      models: ["meta/llama-3.2-11b-vision-instruct", "nvidia/neva-22b"],
      description: "High-throughput GPU-accelerated visual inference for deepfake & morph forensics.",
    },
    {
      id: "zai" as const,
      name: "Z.ai (GLM-4V) / xAI Vision",
      icon: "⚡",
      keyField: "zaiKey" as const,
      modelField: "zaiModel" as const,
      enabledField: "zaiEnabled" as const,
      models: ["glm-4v-plus", "glm-4v", "grok-vision-beta"],
      description: "Bilingual visual reasoning and deep structural frame anomaly examination.",
    },
  ];

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.85)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        backdropFilter: "blur(4px)",
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: "#18181b",
          border: "1px solid #3f3f46",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "760px",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
          color: "#f4f4f5",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: "1px solid #27272a",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "linear-gradient(90deg, #18181b 0%, #27272a 100%)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "24px" }}>🛡️</span>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                SafeGate Multi-Agent AI Forensic Council
              </h2>
              <p style={{ margin: 0, fontSize: "12px", color: "#a1a1aa" }}>
                Ensemble of 5 autonomous multimodal agents for multi-layered consensus verification
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "#a1a1aa",
              fontSize: "20px",
              cursor: "pointer",
              padding: "4px 8px",
              borderRadius: "4px",
            }}
          >
            ✕
          </button>
        </div>

        {/* Notice Banner */}
        <div
          style={{
            padding: "10px 24px",
            backgroundColor: "#09090b",
            borderBottom: "1px solid #27272a",
            fontSize: "12px",
            color: "#38bdf8",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>
            🔒 <strong>Client-Side Storage:</strong> API keys are saved locally in your browser (
            <code>localStorage</code>). They are sent directly to official model endpoints and never
            shared with third-party servers.
          </span>
          <button
            onClick={handleReset}
            style={{
              padding: "3px 8px",
              fontSize: "11px",
              backgroundColor: "#27272a",
              color: "#e4e4e7",
              border: "1px solid #3f3f46",
              borderRadius: "4px",
              cursor: "pointer",
            }}
            title="Reset to pre-configured keys"
          >
            Load Defaults
          </button>
        </div>

        {saveSuccessMsg && (
          <div
            style={{
              padding: "8px 24px",
              backgroundColor: "#065f46",
              color: "#6ee7b7",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            ✓ {saveSuccessMsg}
          </div>
        )}

        {/* Body / Agents List */}
        <div
          style={{
            padding: "20px 24px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "18px",
          }}
        >
          {agents.map((ag) => {
            const isEnabled = config[ag.enabledField];
            const currentKey = config[ag.keyField];
            const currentModel = config[ag.modelField];
            const tRes = testStatus[ag.id];

            return (
              <div
                key={ag.id}
                style={{
                  backgroundColor: "#09090b",
                  border: isEnabled ? "1px solid #3f3f46" : "1px solid #27272a",
                  borderRadius: "10px",
                  padding: "14px 16px",
                  opacity: isEnabled ? 1 : 0.65,
                  transition: "border-color 0.2s, opacity 0.2s",
                }}
              >
                {/* Agent Header */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "18px" }}>{ag.icon}</span>
                    <strong style={{ fontSize: "14px", color: "#f4f4f5" }}>{ag.name}</strong>
                    <span
                      style={{
                        fontSize: "10px",
                        padding: "2px 6px",
                        borderRadius: "10px",
                        backgroundColor: currentKey ? "#052e16" : "#450a0a",
                        color: currentKey ? "#86efac" : "#fca5a5",
                        fontWeight: 700,
                      }}
                    >
                      {currentKey ? "KEY CONFIGURED" : "NO KEY"}
                    </span>
                  </div>

                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor: "pointer",
                      fontSize: "12px",
                      color: isEnabled ? "#38bdf8" : "#71717a",
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, [ag.enabledField]: e.target.checked }))
                      }
                      style={{ accentColor: "#38bdf8", cursor: "pointer" }}
                    />
                    {isEnabled ? "Council Member (Active)" : "Disabled"}
                  </label>
                </div>

                <p style={{ margin: "0 0 10px 0", fontSize: "11px", color: "#a1a1aa" }}>
                  {ag.description}
                </p>

                {/* Key and Model Inputs */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 200px auto", gap: "8px" }}>
                  <div>
                    <input
                      type="password"
                      value={currentKey}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, [ag.keyField]: e.target.value.trim() }))
                      }
                      placeholder={`Enter ${ag.name} API Key...`}
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        backgroundColor: "#18181b",
                        border: "1px solid #3f3f46",
                        borderRadius: "6px",
                        color: "#f4f4f5",
                        fontSize: "12px",
                        fontFamily: "monospace",
                        boxSizing: "border-box",
                      }}
                    />
                  </div>

                  <div>
                    <select
                      value={currentModel}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, [ag.modelField]: e.target.value }))
                      }
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        backgroundColor: "#18181b",
                        border: "1px solid #3f3f46",
                        borderRadius: "6px",
                        color: "#f4f4f5",
                        fontSize: "12px",
                        boxSizing: "border-box",
                        cursor: "pointer",
                      }}
                    >
                      {ag.models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => testAgent(ag.id)}
                    disabled={!currentKey || tRes?.status === "testing"}
                    style={{
                      padding: "8px 12px",
                      backgroundColor: "#27272a",
                      border: "1px solid #3f3f46",
                      borderRadius: "6px",
                      color: currentKey ? "#38bdf8" : "#71717a",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: currentKey ? "pointer" : "not-allowed",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tRes?.status === "testing" ? "Testing..." : "Test Ping"}
                  </button>
                </div>

                {/* Test Feedback */}
                {tRes && (
                  <div
                    style={{
                      marginTop: "6px",
                      fontSize: "11px",
                      color: tRes.status === "ok" ? "#4ade80" : "#f87171",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <span>{tRes.status === "ok" ? "✓" : "✗"}</span>
                    <span>{tRes.msg}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid #27272a",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            backgroundColor: "#121214",
          }}
        >
          <div style={{ fontSize: "12px", color: "#a1a1aa" }}>
            Active Agents:{" "}
            <strong style={{ color: "#38bdf8" }}>
              {[
                config.geminiEnabled && config.geminiKey,
                config.claudeEnabled && config.claudeKey,
                config.openRouterEnabled && config.openRouterKey,
                config.nvidiaEnabled && config.nvidiaKey,
                config.zaiEnabled && config.zaiKey,
              ].filter(Boolean).length}{" "}
              of 5
            </strong>
          </div>

          <div style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={onClose}
              style={{
                padding: "8px 16px",
                backgroundColor: "#27272a",
                border: "1px solid #3f3f46",
                borderRadius: "6px",
                color: "#e4e4e7",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              style={{
                padding: "8px 20px",
                backgroundColor: "#0284c7",
                border: "none",
                borderRadius: "6px",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 2px 8px rgba(2, 132, 199, 0.4)",
              }}
            >
              Save AI Council
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
