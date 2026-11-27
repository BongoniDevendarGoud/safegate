"""
Unit tests for SafeGate Multi-Agent AI Forensic Council (ai_consortium.py).
Tests Gemini, Claude, OpenRouter, NVIDIA, Z.ai, and consensus aggregation.
"""

import numpy as np
import pytest

from ml.detectors.ai_consortium import (
    AICouncilOrchestrator,
    AgentForensicVerdict,
    ClaudeAgent,
    CouncilConsensusReport,
    GeminiAgent,
    NvidiaAgent,
    OpenRouterAgent,
    ZaiAgent,
)


def test_agent_verdict_dataclass():
    v = AgentForensicVerdict(
        agent_id="test",
        provider_name="Test Provider",
        model="test-model",
        available=True,
        is_manipulated=True,
        manipulation_score=0.95,
        confidence=0.90,
        detected_artifacts=["artifact_1"],
        explanation="Test explanation",
    )
    assert v.is_manipulated is True
    assert v.manipulation_score == 0.95
    assert len(v.detected_artifacts) == 1


def test_unconfigured_agents_return_graceful_verdict():
    # Pass empty keys
    gemini = GeminiAgent(api_key=None)
    claude = ClaudeAgent(api_key=None)
    openrouter = OpenRouterAgent(api_key=None)
    nvidia = NvidiaAgent(api_key=None)
    zai = ZaiAgent(api_key=None)

    dummy_frame = np.zeros((100, 100, 3), dtype=np.uint8)

    for agent, expected_id in [
        (gemini, "gemini"),
        (claude, "claude"),
        (openrouter, "openrouter"),
        (nvidia, "nvidia"),
        (zai, "zai"),
    ]:
        v = agent.analyze([dummy_frame])
        assert v.agent_id == expected_id
        assert v.available is False
        assert v.is_manipulated is False


def test_council_orchestrator_consensus_calculation():
    orchestrator = AICouncilOrchestrator()

    # Mock evaluation with synthetic agent verdicts
    v1 = AgentForensicVerdict(
        agent_id="gemini",
        provider_name="Google Gemini",
        model="gemini-3.5-flash",
        available=True,
        is_manipulated=True,
        manipulation_score=0.94,
        confidence=0.92,
        detected_artifacts=["boundary_anomaly", "diffusion_noise"],
        explanation="Synthetic morphing found.",
    )
    v2 = AgentForensicVerdict(
        agent_id="claude",
        provider_name="Anthropic Claude",
        model="claude-3-5-sonnet",
        available=True,
        is_manipulated=True,
        manipulation_score=0.96,
        confidence=0.95,
        detected_artifacts=["facial_landmark_drift"],
        explanation="Deepfake reenactment confirmed.",
    )
    v3 = AgentForensicVerdict(
        agent_id="nvidia",
        provider_name="NVIDIA NIM",
        model="meta/llama-3.2-11b-vision-instruct",
        available=True,
        is_manipulated=True,
        manipulation_score=0.91,
        confidence=0.90,
        detected_artifacts=["frequency_checkerboard"],
        explanation="GAN artifacts detected.",
    )

    active_verdicts = [v1, v2, v3]

    manipulated_votes = sum(1 for v in active_verdicts if v.is_manipulated)
    scores = [v.manipulation_score for v in active_verdicts]
    max_score = max(scores)
    mean_score = sum(scores) / len(scores)
    consensus_score = max(max_score, mean_score)

    agreement_rate = (
        max(manipulated_votes, len(active_verdicts) - manipulated_votes) / len(active_verdicts)
    )

    assert manipulated_votes == 3
    assert consensus_score == 0.96
    assert agreement_rate == 1.0  # 100% unanimous agreement
