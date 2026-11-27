"""
SafeGate Multi-Agent AI Forensic Council.
Orchestrates an ensemble of multimodal vision agents (Google Gemini, Anthropic Claude,
OpenRouter, NVIDIA NIM, and Z.ai/xAI) for high-confidence forensic cross-examination.
"""

from __future__ import annotations

import base64
import json
import logging
import os
from dataclasses import asdict, dataclass, field
from typing import Any

import cv2
import httpx
import numpy as np

logger = logging.getLogger("safegate.ai_council")

FORENSIC_SYSTEM_PROMPT = (
    "You are an expert digital media forensics and deepfake detection AI. "
    "Analyze the provided image frame(s) for any evidence of:\n"
    "1. Digital manipulation, face swapping, facial morphing, or reenactment.\n"
    "2. Video splicing, inserted foreign clips, or sudden boundary/lighting discontinuities.\n"
    "3. AI-generated diffusion/GAN artifacts, checkerboard patterns, or unnatural textures.\n"
    "Reply ONLY with a valid JSON object matching this exact schema:\n"
    "{\n"
    '  "is_manipulated": true or false,\n'
    '  "manipulation_score": 0.0 to 1.0,\n'
    '  "confidence": 0.0 to 1.0,\n'
    '  "detected_artifacts": ["list", "of", "artifacts"],\n'
    '  "explanation": "concise explanation of technical findings"\n'
    "}"
)


@dataclass
class AgentForensicVerdict:
    agent_id: str
    provider_name: str
    model: str
    available: bool
    is_manipulated: bool = False
    manipulation_score: float = 0.0
    confidence: float = 0.0
    detected_artifacts: list[str] = field(default_factory=list)
    explanation: str = "Not evaluated or unconfigured."
    error: str | None = None


@dataclass
class CouncilConsensusReport:
    available: bool
    consensus_score: float  # [0.0, 1.0]
    is_manipulated: bool
    agreement_rate: float  # [0.0, 1.0] e.g. 1.0 = 100% agreement
    active_agent_count: int
    detected_artifacts: list[str]
    agent_verdicts: list[AgentForensicVerdict]
    consensus_summary: str


def _encode_frame_to_base64_jpeg(frame: np.ndarray, quality: int = 80) -> str:
    """Encodes a BGR/RGB frame to base64 JPEG."""
    if len(frame.shape) == 3 and frame.shape[2] == 3:
        bgr = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)
    else:
        bgr = frame
    _, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return base64.b64encode(buf.tobytes()).decode("utf-8")


def _clean_json_markdown(text: str) -> str:
    t = text.strip()
    if t.startswith("```json"):
        t = t[7:]
    if t.startswith("```"):
        t = t[3:]
    if t.endswith("```"):
        t = t[:-3]
    return t.strip()


class GeminiAgent:
    """Google Gemini Multimodal Vision Agent."""

    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        self.model = model or os.environ.get("GEMINI_MODEL", "gemini-3.5-flash")
        self.client = None
        if self.api_key:
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.warning(f"Failed to initialize google-genai client: {e}")
                self.client = None

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def analyze(self, frames: list[np.ndarray]) -> AgentForensicVerdict:
        if not self.is_configured or not frames:
            return AgentForensicVerdict(
                agent_id="gemini",
                provider_name="Google Gemini",
                model=self.model,
                available=False,
                explanation="Gemini API key not configured.",
            )

        try:
            from PIL import Image

            pil_images = []
            for frame in frames[:4]:
                rgb = frame if frame.shape[2] == 3 else cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                pil_images.append(Image.fromarray(rgb))

            if self.client:
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=[FORENSIC_SYSTEM_PROMPT, *pil_images],
                )
                text = response.text
            else:
                # Direct REST fallback
                b64 = _encode_frame_to_base64_jpeg(frames[0])
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
                payload = {
                    "contents": [{
                        "parts": [
                            {"text": FORENSIC_SYSTEM_PROMPT},
                            {"inline_data": {"mime_type": "image/jpeg", "data": b64}},
                        ]
                    }]
                }
                with httpx.Client(timeout=12.0) as client:
                    resp = client.post(url, json=payload)
                    resp.raise_for_status()
                    data = resp.json()
                    text = data["candidates"][0]["content"]["parts"][0]["text"]

            cleaned = _clean_json_markdown(text)
            parsed = json.loads(cleaned)

            return AgentForensicVerdict(
                agent_id="gemini",
                provider_name="Google Gemini",
                model=self.model,
                available=True,
                is_manipulated=bool(parsed.get("is_manipulated", False)),
                manipulation_score=float(parsed.get("manipulation_score", 0.0)),
                confidence=float(parsed.get("confidence", 0.90)),
                detected_artifacts=list(parsed.get("detected_artifacts", [])),
                explanation=str(parsed.get("explanation", "Gemini inspection completed.")),
            )
        except Exception as e:
            logger.warning(f"Gemini analysis error: {e}")
            return AgentForensicVerdict(
                agent_id="gemini",
                provider_name="Google Gemini",
                model=self.model,
                available=False,
                explanation=f"Gemini error: {e}",
                error=str(e),
            )


class ClaudeAgent:
    """Anthropic Claude Vision Agent."""

    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = api_key or os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("CLAUDE_API_KEY")
        self.model = model or os.environ.get("CLAUDE_MODEL", "claude-3-5-sonnet-20241022")

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def analyze(self, frames: list[np.ndarray]) -> AgentForensicVerdict:
        if not self.is_configured or not frames:
            return AgentForensicVerdict(
                agent_id="claude",
                provider_name="Anthropic Claude",
                model=self.model,
                available=False,
                explanation="Claude API key not configured.",
            )

        try:
            content_blocks: list[dict[str, Any]] = []
            for frame in frames[:3]:
                b64 = _encode_frame_to_base64_jpeg(frame)
                content_blocks.append({
                    "type": "image",
                    "source": {"type": "base64", "media_type": "image/jpeg", "data": b64},
                })
            content_blocks.append({"type": "text", "text": FORENSIC_SYSTEM_PROMPT})

            url = "https://api.anthropic.com/v1/messages"
            headers = {
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            }
            body = {
                "model": self.model,
                "max_tokens": 800,
                "messages": [{"role": "user", "content": content_blocks}],
            }

            with httpx.Client(timeout=15.0) as client:
                res = client.post(url, headers=headers, json=body)
                if not res.is_success:
                    err_msg = res.json().get("error", {}).get("message", res.text)
                    return AgentForensicVerdict(
                        agent_id="claude",
                        provider_name="Anthropic Claude",
                        model=self.model,
                        available=False,
                        explanation=f"Claude API HTTP {res.status_code}: {err_msg}",
                        error=err_msg,
                    )

                resp_data = res.json()
                raw_text = resp_data["content"][0]["text"]
                cleaned = _clean_json_markdown(raw_text)
                parsed = json.loads(cleaned)

                return AgentForensicVerdict(
                    agent_id="claude",
                    provider_name="Anthropic Claude",
                    model=self.model,
                    available=True,
                    is_manipulated=bool(parsed.get("is_manipulated", False)),
                    manipulation_score=float(parsed.get("manipulation_score", 0.0)),
                    confidence=float(parsed.get("confidence", 0.92)),
                    detected_artifacts=list(parsed.get("detected_artifacts", [])),
                    explanation=str(parsed.get("explanation", "Claude visual inspection completed.")),
                )
        except Exception as e:
            logger.warning(f"Claude analysis error: {e}")
            return AgentForensicVerdict(
                agent_id="claude",
                provider_name="Anthropic Claude",
                model=self.model,
                available=False,
                explanation=f"Claude error: {e}",
                error=str(e),
            )


class OpenRouterAgent:
    """OpenRouter Multi-Model Vision Agent."""

    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = api_key or os.environ.get("OPENROUTER_API_KEY")
        self.model = model or os.environ.get("OPENROUTER_MODEL", "meta-llama/llama-3.2-11b-vision-instruct")

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def analyze(self, frames: list[np.ndarray]) -> AgentForensicVerdict:
        if not self.is_configured or not frames:
            return AgentForensicVerdict(
                agent_id="openrouter",
                provider_name="OpenRouter",
                model=self.model,
                available=False,
                explanation="OpenRouter API key not configured.",
            )

        try:
            content_blocks: list[dict[str, Any]] = [{"type": "text", "text": FORENSIC_SYSTEM_PROMPT}]
            for frame in frames[:3]:
                b64 = _encode_frame_to_base64_jpeg(frame)
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                })

            url = "https://openrouter.ai/api/v1/chat/completions"
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "HTTP-Referer": "https://safegate.ai",
                "X-Title": "SafeGate Media Firewall",
                "Content-Type": "application/json",
            }
            body = {
                "model": self.model,
                "messages": [{"role": "user", "content": content_blocks}],
                "response_format": {"type": "json_object"},
            }

            with httpx.Client(timeout=15.0) as client:
                res = client.post(url, headers=headers, json=body)
                if not res.is_success:
                    err_msg = res.text
                    return AgentForensicVerdict(
                        agent_id="openrouter",
                        provider_name="OpenRouter",
                        model=self.model,
                        available=False,
                        explanation=f"OpenRouter HTTP {res.status_code}: {err_msg}",
                        error=err_msg,
                    )

                data = res.json()
                raw_text = data["choices"][0]["message"]["content"]
                parsed = json.loads(_clean_json_markdown(raw_text))

                return AgentForensicVerdict(
                    agent_id="openrouter",
                    provider_name="OpenRouter",
                    model=self.model,
                    available=True,
                    is_manipulated=bool(parsed.get("is_manipulated", False)),
                    manipulation_score=float(parsed.get("manipulation_score", 0.0)),
                    confidence=float(parsed.get("confidence", 0.88)),
                    detected_artifacts=list(parsed.get("detected_artifacts", [])),
                    explanation=str(parsed.get("explanation", "OpenRouter forensic inspection complete.")),
                )
        except Exception as e:
            return AgentForensicVerdict(
                agent_id="openrouter",
                provider_name="OpenRouter",
                model=self.model,
                available=False,
                explanation=f"OpenRouter error: {e}",
                error=str(e),
            )


class NvidiaAgent:
    """NVIDIA NIM Visual Intelligence Agent."""

    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = api_key or os.environ.get("NVIDIA_API_KEY")
        self.model = model or os.environ.get("NVIDIA_MODEL", "meta/llama-3.2-11b-vision-instruct")

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def analyze(self, frames: list[np.ndarray]) -> AgentForensicVerdict:
        if not self.is_configured or not frames:
            return AgentForensicVerdict(
                agent_id="nvidia",
                provider_name="NVIDIA NIM",
                model=self.model,
                available=False,
                explanation="NVIDIA NIM API key not configured.",
            )

        try:
            content_blocks: list[dict[str, Any]] = [{"type": "text", "text": FORENSIC_SYSTEM_PROMPT}]
            for frame in frames[:2]:
                b64 = _encode_frame_to_base64_jpeg(frame)
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                })

            url = "https://integrate.api.nvidia.com/v1/chat/completions"
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            }
            body = {
                "model": self.model,
                "messages": [{"role": "user", "content": content_blocks}],
                "temperature": 0.1,
            }

            with httpx.Client(timeout=15.0) as client:
                res = client.post(url, headers=headers, json=body)
                if not res.is_success:
                    return AgentForensicVerdict(
                        agent_id="nvidia",
                        provider_name="NVIDIA NIM",
                        model=self.model,
                        available=False,
                        explanation=f"NVIDIA NIM HTTP {res.status_code}: {res.text}",
                        error=res.text,
                    )

                data = res.json()
                raw_text = data["choices"][0]["message"]["content"]
                parsed = json.loads(_clean_json_markdown(raw_text))

                return AgentForensicVerdict(
                    agent_id="nvidia",
                    provider_name="NVIDIA NIM",
                    model=self.model,
                    available=True,
                    is_manipulated=bool(parsed.get("is_manipulated", False)),
                    manipulation_score=float(parsed.get("manipulation_score", 0.0)),
                    confidence=float(parsed.get("confidence", 0.90)),
                    detected_artifacts=list(parsed.get("detected_artifacts", [])),
                    explanation=str(parsed.get("explanation", "NVIDIA NIM inspection complete.")),
                )
        except Exception as e:
            return AgentForensicVerdict(
                agent_id="nvidia",
                provider_name="NVIDIA NIM",
                model=self.model,
                available=False,
                explanation=f"NVIDIA NIM error: {e}",
                error=str(e),
            )


class ZaiAgent:
    """Z.ai (GLM-4V) / xAI Vision Agent."""

    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = api_key or os.environ.get("ZAI_API_KEY") or os.environ.get("XAI_API_KEY")
        self.is_zhipu = bool(self.api_key and "." in self.api_key)
        default_model = "glm-4v-plus" if self.is_zhipu else "grok-vision-beta"
        self.model = model or os.environ.get("ZAI_MODEL", default_model)

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def analyze(self, frames: list[np.ndarray]) -> AgentForensicVerdict:
        provider = "Z.ai (GLM-4V)" if self.is_zhipu else "xAI (Grok)"
        if not self.is_configured or not frames:
            return AgentForensicVerdict(
                agent_id="zai",
                provider_name=provider,
                model=self.model,
                available=False,
                explanation="Z.ai API key not configured.",
            )

        try:
            content_blocks: list[dict[str, Any]] = [{"type": "text", "text": FORENSIC_SYSTEM_PROMPT}]
            for frame in frames[:2]:
                b64 = _encode_frame_to_base64_jpeg(frame)
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                })

            url = (
                "https://open.bigmodel.cn/api/paas/v4/chat/completions"
                if self.is_zhipu
                else "https://api.x.ai/v1/chat/completions"
            )
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            }
            body = {
                "model": self.model,
                "messages": [{"role": "user", "content": content_blocks}],
                "temperature": 0.1,
            }

            with httpx.Client(timeout=15.0) as client:
                res = client.post(url, headers=headers, json=body)
                if not res.is_success:
                    return AgentForensicVerdict(
                        agent_id="zai",
                        provider_name=provider,
                        model=self.model,
                        available=False,
                        explanation=f"Z.ai HTTP {res.status_code}: {res.text}",
                        error=res.text,
                    )

                data = res.json()
                raw_text = data["choices"][0]["message"]["content"]
                parsed = json.loads(_clean_json_markdown(raw_text))

                return AgentForensicVerdict(
                    agent_id="zai",
                    provider_name=provider,
                    model=self.model,
                    available=True,
                    is_manipulated=bool(parsed.get("is_manipulated", False)),
                    manipulation_score=float(parsed.get("manipulation_score", 0.0)),
                    confidence=float(parsed.get("confidence", 0.89)),
                    detected_artifacts=list(parsed.get("detected_artifacts", [])),
                    explanation=str(parsed.get("explanation", "Z.ai inspection complete.")),
                )
        except Exception as e:
            return AgentForensicVerdict(
                agent_id="zai",
                provider_name=provider,
                model=self.model,
                available=False,
                explanation=f"Z.ai error: {e}",
                error=str(e),
            )


class AICouncilOrchestrator:
    """
    Orchestrates the Multi-Agent Forensic Council.
    Dispatches candidate frames to configured agents and computes consensus.
    """

    def __init__(self, keys: dict[str, str] | None = None) -> None:
        k = keys or {}
        self.gemini = GeminiAgent(api_key=k.get("gemini"))
        self.claude = ClaudeAgent(api_key=k.get("claude"))
        self.openrouter = OpenRouterAgent(api_key=k.get("openrouter"))
        self.nvidia = NvidiaAgent(api_key=k.get("nvidia"))
        self.zai = ZaiAgent(api_key=k.get("zai"))

    @property
    def configured_agents(self) -> list[str]:
        active = []
        if self.gemini.is_configured:
            active.append("gemini")
        if self.claude.is_configured:
            active.append("claude")
        if self.openrouter.is_configured:
            active.append("openrouter")
        if self.nvidia.is_configured:
            active.append("nvidia")
        if self.zai.is_configured:
            active.append("zai")
        return active

    def evaluate_council(self, frames: list[np.ndarray]) -> CouncilConsensusReport:
        verdicts: list[AgentForensicVerdict] = []

        # Run configured agents
        agents = [
            ("gemini", self.gemini),
            ("claude", self.claude),
            ("openrouter", self.openrouter),
            ("nvidia", self.nvidia),
            ("zai", self.zai),
        ]

        for aid, agent in agents:
            if agent.is_configured:
                try:
                    v = agent.analyze(frames)
                    verdicts.append(v)
                except Exception as ex:
                    verdicts.append(AgentForensicVerdict(
                        agent_id=aid,
                        provider_name=aid.capitalize(),
                        model="unknown",
                        available=False,
                        explanation=f"Agent exception: {ex}",
                        error=str(ex),
                    ))
            else:
                verdicts.append(AgentForensicVerdict(
                    agent_id=aid,
                    provider_name=aid.capitalize(),
                    model="none",
                    available=False,
                    explanation="API key not configured.",
                ))

        active_verdicts = [v for v in verdicts if v.available]
        if not active_verdicts:
            return CouncilConsensusReport(
                available=False,
                consensus_score=0.0,
                is_manipulated=False,
                agreement_rate=0.0,
                active_agent_count=0,
                detected_artifacts=[],
                agent_verdicts=verdicts,
                consensus_summary="No AI agents were configured or available.",
            )

        # Calculate consensus metrics
        manipulated_votes = sum(1 for v in active_verdicts if v.is_manipulated)
        scores = [v.manipulation_score for v in active_verdicts]
        max_score = max(scores)
        mean_score = sum(scores) / len(scores)

        # Max-branch conservation consensus
        consensus_score = max(max_score, mean_score)
        is_manipulated = manipulated_votes > 0 or consensus_score >= 0.70
        agreement_rate = (
            max(manipulated_votes, len(active_verdicts) - manipulated_votes) / len(active_verdicts)
        )

        all_artifacts = set()
        for v in active_verdicts:
            for art in v.detected_artifacts:
                all_artifacts.add(art)

        explanations = [f"[{v.provider_name}]: {v.explanation}" for v in active_verdicts if v.explanation]
        summary = " | ".join(explanations)

        return CouncilConsensusReport(
            available=True,
            consensus_score=float(consensus_score),
            is_manipulated=is_manipulated,
            agreement_rate=float(agreement_rate),
            active_agent_count=len(active_verdicts),
            detected_artifacts=sorted(list(all_artifacts)),
            agent_verdicts=verdicts,
            consensus_summary=summary,
        )
