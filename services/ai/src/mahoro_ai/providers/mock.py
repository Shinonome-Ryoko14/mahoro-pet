from __future__ import annotations

import asyncio
import re
from collections.abc import AsyncIterator

_MOCK_RULES: list[tuple[re.Pattern[str], str, str, str, float]] = [
    (
        re.compile(r"你好|您好|hello|hi\b|在吗|早上好|晚上好", re.I),
        "happy",
        "wave",
        "主人，欢迎回来。今天也一起加油吧。",
        0.7,
    ),
    (
        re.compile(r"累|疲|困|难受|加班|压力|tired|exhausted", re.I),
        "sad",
        "comfort",
        "辛苦了……先休息一下吧。我会安静地陪着你，不会吵你的。",
        0.8,
    ),
    (
        re.compile(r"吃|饿|甜|蛋糕|点心|food|hungry", re.I),
        "happy",
        "smile",
        "甜点的话……我也很喜欢。要不要一起吃点东西？",
        0.7,
    ),
    (
        re.compile(r"你是谁|名字|叫什么|who are you|your name", re.I),
        "shy",
        "none",
        "我是 Mahoro。一个想安静陪在主人身边的……有点冒失的女仆。",
        0.5,
    ),
    (
        re.compile(r"喜欢|爱你|抱抱|love you", re.I),
        "shy",
        "shy",
        "这、这种话……要让人怎么回答啊。不过，谢谢你。",
        0.9,
    ),
    (
        re.compile(r"再见|晚安|bye|good night", re.I),
        "neutral",
        "wave",
        "晚安，主人。明天也要好好照顾自己。",
        0.6,
    ),
]


class MockProvider:
    """Deterministic offline persona used when no API key is configured."""

    name = "mock"
    model = "mock-persona-v1"
    is_mock = True

    def __init__(self, delay_ms: int = 18) -> None:
        self._delay = max(0, delay_ms) / 1000

    async def stream_chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]:
        del temperature, max_tokens
        user_text = next(
            (message["content"] for message in reversed(messages) if message["role"] == "user"),
            "",
        )
        emotion, gesture, reply, intensity = self._pick(user_text)
        # Emit tags in separate chunks so the streaming control parser is exercised.
        yield f"<emotion>{emotion}</emotion>"
        if self._delay:
            await asyncio.sleep(self._delay)
        yield f"<gesture>{gesture}</gesture>"
        if self._delay:
            await asyncio.sleep(self._delay)
        yield f"<intensity>{intensity}</intensity>"
        for index in range(0, len(reply), 3):
            if self._delay:
                await asyncio.sleep(self._delay)
            yield reply[index : index + 3]

    @staticmethod
    def _pick(text: str) -> tuple[str, str, str, float]:
        for pattern, emotion, gesture, reply, intensity in _MOCK_RULES:
            if pattern.search(text):
                return emotion, gesture, reply, intensity
        return (
            "neutral",
            "nod",
            "嗯，我在听。主人愿意再多说一点吗？",
            0.5,
        )
