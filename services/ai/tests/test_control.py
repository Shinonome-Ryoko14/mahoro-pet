from __future__ import annotations

from mahoro_ai.control import ControlStreamParser, parse_control


def test_parse_control_strips_tags() -> None:
    parsed = parse_control(
        "<emotion>happy</emotion><gesture>wave</gesture><intensity>0.8</intensity>欢迎回来。"
    )
    assert parsed.text == "欢迎回来。"
    assert parsed.emotion == "happy"
    assert parsed.gesture == "wave"
    assert parsed.intensity == 0.8


def test_parse_control_supports_legacy_action_and_memory() -> None:
    parsed = parse_control(
        "<action>nod</action><memory>User likes warm tea.</memory>好的。"
    )
    assert parsed.gesture == "nod"
    assert parsed.memory == "User likes warm tea."
    assert parsed.text == "好的。"


def test_parse_control_falls_back_on_unknown_values() -> None:
    parsed = parse_control("<emotion>explode</emotion><gesture>dance</gesture>嗯。")
    assert parsed.emotion == "neutral"
    assert parsed.gesture == "none"
    assert parsed.text == "嗯。"


def test_stream_parser_holds_partial_tags() -> None:
    parser = ControlStreamParser()
    assert parser.push("<emo") == ""
    assert parser.push("tion>happy</emo") == ""
    assert parser.push("tion><gesture>smile</gesture>今天") == "今天"
    assert parser.push("也要加油。") == "也要加油。"
    final = parser.finish()
    assert final.text == "今天也要加油。"
    assert final.emotion == "happy"
    assert final.gesture == "smile"
