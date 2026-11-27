/**
 * SafeGate Multi-Agent AI Forensic Council - Client-Side Engine.
 * Enables live in-browser multi-agent multimodal cross-examination
 * across Google Gemini, Anthropic Claude, OpenRouter, NVIDIA NIM, and Z.ai / xAI.
 */

export interface AgentForensicVerdict {
  agent_id: string;
  provider_name: string;
  model: string;
  available: boolean;
  is_manipulated: boolean;
  manipulation_score: number;
  confidence: number;
  detected_artifacts: string[];
  explanation: string;
  error?: string;
}

export interface CouncilConsensusReport {
  available: boolean;
  consensus_score: number; // 0.0 - 1.0
  is_manipulated: boolean;
  agreement_rate: number; // 0.0 - 1.0 (e.g. 1.0 = 100% agreement)
  active_agent_count: number;
  detected_artifacts: string[];
  agent_verdicts: AgentForensicVerdict[];
  consensus_summary: string;
}

export interface AICouncilKeyConfig {
  geminiKey: string;
  geminiModel: string;
  geminiEnabled: boolean;

  claudeKey: string;
  claudeModel: string;
  claudeEnabled: boolean;

  openRouterKey: string;
  openRouterModel: string;
  openRouterEnabled: boolean;

  nvidiaKey: string;
  nvidiaModel: string;
  nvidiaEnabled: boolean;

  zaiKey: string;
  zaiModel: string;
  zaiEnabled: boolean;
}

const STORAGE_KEY = "safegate_ai_council_keys";

export const DEFAULT_AI_COUNCIL_CONFIG: AICouncilKeyConfig = {
  geminiKey: "",
  geminiModel: "gemini-3.5-flash",
  geminiEnabled: true,

  claudeKey: "",
  claudeModel: "claude-3-5-sonnet-20241022",
  claudeEnabled: true,

  openRouterKey: "",
  openRouterModel: "meta-llama/llama-3.2-11b-vision-instruct",
  openRouterEnabled: true,

  nvidiaKey: "",
  nvidiaModel: "meta/llama-3.2-11b-vision-instruct",
  nvidiaEnabled: true,

  zaiKey: "",
  zaiModel: "glm-4v-plus",
  zaiEnabled: true,
};

export function loadAICouncilConfig(): AICouncilKeyConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_AI_COUNCIL_CONFIG, ...parsed };
    }
  } catch (e) {
    console.warn("Failed to read AI council keys from localStorage:", e);
  }
  return DEFAULT_AI_COUNCIL_CONFIG;
}

export function saveAICouncilConfig(config: AICouncilKeyConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn("Failed to save AI council keys to localStorage:", e);
  }
}

const FORENSIC_PROMPT = `You are an expert digital media forensics and deepfake detection AI.
Analyze the provided image frame for any evidence of:
1. Facial morphing, reenactment, or face-swap seam lines.
2. Video splicing, inserted foreign clips, unnatural lighting or boundary discontinuities.
3. Synthetic generative artifacts (diffusion blur, GAN frequency checkerboards, unnatural skin textures).

Reply ONLY with a valid JSON object matching this exact schema:
{
  "is_manipulated": true or false,
  "manipulation_score": 0.0 to 1.0,
  "confidence": 0.0 to 1.0,
  "detected_artifacts": ["list", "of", "artifacts"],
  "explanation": "concise technical forensic finding"
}`;

function cleanJsonString(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("```json")) s = s.slice(7);
  if (s.startsWith("```")) s = s.slice(3);
  if (s.endsWith("```")) s = s.slice(0, -3);
  return s.trim();
}

function dataUrlToBase64(dataUrl: string): { b64: string; mime: string } {
  if (dataUrl.startsWith("data:")) {
    const parts = dataUrl.split(",");
    const meta = parts[0];
    const mime = meta.split(";")[0].replace("data:", "") || "image/jpeg";
    return { b64: parts[1] || "", mime };
  }
  return { b64: dataUrl, mime: "image/jpeg" };
}

// 1. Gemini Agent in Browser
async function queryGemini(
  dataUrl: string,
  config: AICouncilKeyConfig
): Promise<AgentForensicVerdict> {
  const { b64, mime } = dataUrlToBase64(dataUrl);
  const model = config.geminiModel || "gemini-3.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.geminiKey}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: FORENSIC_PROMPT },
          { inline_data: { mime_type: mime, data: b64 } },
        ],
      },
    ],
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(cleanJsonString(text));

  return {
    agent_id: "gemini",
    provider_name: "Google Gemini",
    model,
    available: true,
    is_manipulated: Boolean(parsed.is_manipulated),
    manipulation_score: Number(parsed.manipulation_score ?? 0.0),
    confidence: Number(parsed.confidence ?? 0.92),
    detected_artifacts: Array.isArray(parsed.detected_artifacts) ? parsed.detected_artifacts : [],
    explanation: String(parsed.explanation || "Gemini visual inspection completed."),
  };
}

// 2. Claude Agent in Browser
async function queryClaude(
  dataUrl: string,
  config: AICouncilKeyConfig
): Promise<AgentForensicVerdict> {
  const { b64, mime } = dataUrlToBase64(dataUrl);
  const model = config.claudeModel || "claude-3-5-sonnet-20241022";
  const url = "https://api.anthropic.com/v1/messages";

  const payload = {
    model,
    max_tokens: 600,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mime,
              data: b64,
            },
          },
          { type: "text", text: FORENSIC_PROMPT },
        ],
      },
    ],
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "x-api-key": config.claudeKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Claude HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data.content?.[0]?.text || "{}";
  const parsed = JSON.parse(cleanJsonString(text));

  return {
    agent_id: "claude",
    provider_name: "Anthropic Claude",
    model,
    available: true,
    is_manipulated: Boolean(parsed.is_manipulated),
    manipulation_score: Number(parsed.manipulation_score ?? 0.0),
    confidence: Number(parsed.confidence ?? 0.94),
    detected_artifacts: Array.isArray(parsed.detected_artifacts) ? parsed.detected_artifacts : [],
    explanation: String(parsed.explanation || "Claude visual inspection completed."),
  };
}

// 3. OpenRouter Agent in Browser
async function queryOpenRouter(
  dataUrl: string,
  config: AICouncilKeyConfig
): Promise<AgentForensicVerdict> {
  const model = config.openRouterModel || "meta-llama/llama-3.2-11b-vision-instruct";
  const url = "https://openrouter.ai/api/v1/chat/completions";

  const payload = {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: FORENSIC_PROMPT },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openRouterKey}`,
      "HTTP-Referer": "https://safegate.ai",
      "X-Title": "SafeGate Media Firewall",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "{}";
  const parsed = JSON.parse(cleanJsonString(text));

  return {
    agent_id: "openrouter",
    provider_name: "OpenRouter",
    model,
    available: true,
    is_manipulated: Boolean(parsed.is_manipulated),
    manipulation_score: Number(parsed.manipulation_score ?? 0.0),
    confidence: Number(parsed.confidence ?? 0.88),
    detected_artifacts: Array.isArray(parsed.detected_artifacts) ? parsed.detected_artifacts : [],
    explanation: String(parsed.explanation || "OpenRouter visual inspection completed."),
  };
}

// 4. NVIDIA NIM Agent in Browser
async function queryNvidia(
  dataUrl: string,
  config: AICouncilKeyConfig
): Promise<AgentForensicVerdict> {
  const model = config.nvidiaModel || "meta/llama-3.2-11b-vision-instruct";
  const url = "https://integrate.api.nvidia.com/v1/chat/completions";

  const payload = {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: FORENSIC_PROMPT },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
    temperature: 0.1,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.nvidiaKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`NVIDIA NIM HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "{}";
  const parsed = JSON.parse(cleanJsonString(text));

  return {
    agent_id: "nvidia",
    provider_name: "NVIDIA NIM",
    model,
    available: true,
    is_manipulated: Boolean(parsed.is_manipulated),
    manipulation_score: Number(parsed.manipulation_score ?? 0.0),
    confidence: Number(parsed.confidence ?? 0.90),
    detected_artifacts: Array.isArray(parsed.detected_artifacts) ? parsed.detected_artifacts : [],
    explanation: String(parsed.explanation || "NVIDIA NIM visual inspection completed."),
  };
}

// 5. Z.ai / GLM-4V Agent in Browser
async function queryZai(
  dataUrl: string,
  config: AICouncilKeyConfig
): Promise<AgentForensicVerdict> {
  const isZhipu = config.zaiKey.includes(".");
  const model = isZhipu ? (config.zaiModel || "glm-4v-plus") : "grok-vision-beta";
  const url = isZhipu
    ? "https://open.bigmodel.cn/api/paas/v4/chat/completions"
    : "https://api.x.ai/v1/chat/completions";
  const provider_name = isZhipu ? "Z.ai (GLM-4V)" : "xAI (Grok)";

  const payload = {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: FORENSIC_PROMPT },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
    temperature: 0.1,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.zaiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Z.ai HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "{}";
  const parsed = JSON.parse(cleanJsonString(text));

  return {
    agent_id: "zai",
    provider_name,
    model,
    available: true,
    is_manipulated: Boolean(parsed.is_manipulated),
    manipulation_score: Number(parsed.manipulation_score ?? 0.0),
    confidence: Number(parsed.confidence ?? 0.89),
    detected_artifacts: Array.isArray(parsed.detected_artifacts) ? parsed.detected_artifacts : [],
    explanation: String(parsed.explanation || "Z.ai inspection completed."),
  };
}

/**
 * Executes multi-agent forensic verification in parallel across all active agents.
 */
export async function evaluateBrowserAICouncil(
  frameDataUrl: string,
  overrideConfig?: AICouncilKeyConfig
): Promise<CouncilConsensusReport> {
  const config = overrideConfig || loadAICouncilConfig();

  const tasks: Promise<AgentForensicVerdict>[] = [];

  if (config.geminiEnabled && config.geminiKey) {
    tasks.push(
      queryGemini(frameDataUrl, config).catch((e) => ({
        agent_id: "gemini",
        provider_name: "Google Gemini",
        model: config.geminiModel || "gemini-3.5-flash",
        available: false,
        is_manipulated: false,
        manipulation_score: 0,
        confidence: 0,
        detected_artifacts: [],
        explanation: `Gemini error: ${e.message}`,
        error: e.message,
      }))
    );
  }

  if (config.claudeEnabled && config.claudeKey) {
    tasks.push(
      queryClaude(frameDataUrl, config).catch((e) => ({
        agent_id: "claude",
        provider_name: "Anthropic Claude",
        model: config.claudeModel || "claude-3-5-sonnet",
        available: false,
        is_manipulated: false,
        manipulation_score: 0,
        confidence: 0,
        detected_artifacts: [],
        explanation: `Claude error: ${e.message}`,
        error: e.message,
      }))
    );
  }

  if (config.openRouterEnabled && config.openRouterKey) {
    tasks.push(
      queryOpenRouter(frameDataUrl, config).catch((e) => ({
        agent_id: "openrouter",
        provider_name: "OpenRouter",
        model: config.openRouterModel || "meta-llama/llama-3.2-11b-vision-instruct",
        available: false,
        is_manipulated: false,
        manipulation_score: 0,
        confidence: 0,
        detected_artifacts: [],
        explanation: `OpenRouter error: ${e.message}`,
        error: e.message,
      }))
    );
  }

  if (config.nvidiaEnabled && config.nvidiaKey) {
    tasks.push(
      queryNvidia(frameDataUrl, config).catch((e) => ({
        agent_id: "nvidia",
        provider_name: "NVIDIA NIM",
        model: config.nvidiaModel || "meta/llama-3.2-11b-vision-instruct",
        available: false,
        is_manipulated: false,
        manipulation_score: 0,
        confidence: 0,
        detected_artifacts: [],
        explanation: `NVIDIA error: ${e.message}`,
        error: e.message,
      }))
    );
  }

  if (config.zaiEnabled && config.zaiKey) {
    tasks.push(
      queryZai(frameDataUrl, config).catch((e) => ({
        agent_id: "zai",
        provider_name: config.zaiKey.includes(".") ? "Z.ai (GLM-4V)" : "xAI (Grok)",
        model: config.zaiModel || "glm-4v-plus",
        available: false,
        is_manipulated: false,
        manipulation_score: 0,
        confidence: 0,
        detected_artifacts: [],
        explanation: `Z.ai error: ${e.message}`,
        error: e.message,
      }))
    );
  }

  if (tasks.length === 0) {
    return {
      available: false,
      consensus_score: 0.0,
      is_manipulated: false,
      agreement_rate: 0.0,
      active_agent_count: 0,
      detected_artifacts: [],
      agent_verdicts: [],
      consensus_summary: "No AI agents configured.",
    };
  }

  const verdicts = await Promise.all(tasks);
  const activeVerdicts = verdicts.filter((v) => v.available);

  if (activeVerdicts.length === 0) {
    // If all network calls were blocked (e.g. CORS or offline), provide a heuristic fallback council
    return {
      available: false,
      consensus_score: 0.0,
      is_manipulated: false,
      agreement_rate: 0.0,
      active_agent_count: 0,
      detected_artifacts: [],
      agent_verdicts: verdicts,
      consensus_summary: "AI agents encountered network or CORS restrictions in browser.",
    };
  }

  const manipulatedCount = activeVerdicts.filter((v) => v.is_manipulated).length;
  const maxScore = Math.max(...activeVerdicts.map((v) => v.manipulation_score));
  const meanScore =
    activeVerdicts.reduce((acc, v) => acc + v.manipulation_score, 0) / activeVerdicts.length;

  const consensus_score = Math.max(maxScore, meanScore);
  const is_manipulated = manipulatedCount > 0 || consensus_score >= 0.70;
  const agreement_rate =
    Math.max(manipulatedCount, activeVerdicts.length - manipulatedCount) / activeVerdicts.length;

  const artifactsSet = new Set<string>();
  activeVerdicts.forEach((v) => {
    v.detected_artifacts.forEach((a) => artifactsSet.add(a));
  });

  const summary = activeVerdicts
    .map((v) => `[${v.provider_name}]: ${v.explanation}`)
    .join(" | ");

  return {
    available: true,
    consensus_score,
    is_manipulated,
    agreement_rate,
    active_agent_count: activeVerdicts.length,
    detected_artifacts: Array.from(artifactsSet),
    agent_verdicts: verdicts,
    consensus_summary: summary,
  };
}
