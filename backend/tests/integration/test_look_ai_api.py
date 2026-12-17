"""Проверки умной замены вещи и ИИ-разбора образа с подменной моделью."""

import json
import uuid
from typing import Any

from fastapi.testclient import TestClient

from app.schemas.look_replace import AiReplacement, AiReplacementChoice
from app.schemas.look_review import AiAdvice, AiHarmony, AiItemComment, AiLookReview
from tests.fakes import FakeLLM

# Женская фигура: футболка S (грудь 86–92, талия 70–76), брюки M (талия 68–72, бёдра 94–98).
BODY: dict[str, Any] = {
    "gender": "female",
    "height_cm": 166,
    "weight_kg": 57,
    "chest_cm": 90,
    "waist_cm": 70,
    "hips_cm": 95,
}
CONTEXT: dict[str, Any] = {
    "measurements": BODY,
    "style": "casual",
    "occasion": "everyday",
    "budget_kzt": 36_000,
    "palette_hex": ["#111111"],
}


def ids(client: TestClient) -> dict[str, int]:
    """ID тестовых товаров по названию."""
    return {item["title"]: item["id"] for item in client.get("/catalog").json()["items"]}


def replace_body(item: dict[str, int], **changes: Any) -> dict[str, Any]:
    """Замена базовой футболки в образе «футболка + карго». Вторая вещь капсулы — прямые брюки."""
    body = {
        **CONTEXT,
        "items": [
            {"product_id": item["Футболка базовая"], "size_label": "S"},
            {"product_id": item["Брюки карго"], "size_label": "M"},
        ],
        "replace_product_id": item["Футболка базовая"],
        "wish": "similar",
        "capsule_looks": [
            [item["Футболка базовая"], item["Брюки карго"]],
            [item["Футболка базовая"], item["Брюки прямые"]],
        ],
    }
    return {**body, **changes}


def post(client: TestClient, path: str, body: dict[str, Any], client_id: str | None = None) -> Any:
    """Запрос к эндпоинтам образа с анонимным ID."""
    headers = {"X-Client-Id": client_id or str(uuid.uuid4())}
    return client.post(path, json=body, headers=headers)


def choice(*item_ids: int) -> AiReplacement:
    """Ответ модели с заданными заменами."""
    return AiReplacement(
        choices=[AiReplacementChoice(item_id=i, reason="Чёрный цвет из палитры.") for i in item_ids]
    )


# --- Замена вещи ---


def test_replace_success_with_prices_for_both_modes(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [choice(item["Футболка оверсайз"])]
    response = post(client, "/looks/replace", replace_body(item))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "ai"
    assert body["look_total_kzt"] == 4990 + 12990
    assert body["capsule_total_kzt"] == 4990 + 12990 + 14990
    option = body["options"][0]
    assert option["item"]["product"]["title"] == "Футболка оверсайз"
    assert option["item"]["recommended_size"] == "S"
    assert option["reason"] == "Чёрный цвет из палитры."
    assert option["price_diff_kzt"] == 3000
    assert option["look_total_kzt"] == 7990 + 12990
    # Только в образе: базовая футболка остаётся во втором образе и в смете.
    assert option["look_only"] == {
        "total_kzt": 40960,
        "remaining_kzt": -4960,
        "over_budget_kzt": 4960,
    }
    # Во всей капсуле: базовая футболка уходит из сметы.
    assert option["everywhere"] == {"total_kzt": 35970, "remaining_kzt": 30, "over_budget_kzt": 0}
    assert response.headers["X-Look-AI-Remaining"] == "19"


def test_over_budget_candidate_is_shown_not_dropped(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [choice(item["Футболка оверсайз"])]
    response = post(client, "/looks/replace", replace_body(item, budget_kzt=30_000))
    assert response.status_code == 200, response.text
    _, messages = fake_llm.calls[0]
    candidate = json.loads(messages[0].text)["candidates"][0]
    assert candidate["over_budget_kzt"] == 5970
    assert response.json()["options"][0]["everywhere"]["over_budget_kzt"] == 5970


def test_replace_prompt_has_no_personal_data(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [choice(item["Футболка оверсайз"])]
    client_id = str(uuid.uuid4())
    post(client, "/looks/replace", replace_body(item), client_id)
    _, messages = fake_llm.calls[0]
    payload = json.loads(messages[0].text)
    assert "measurements" not in payload
    assert client_id not in messages[0].text
    assert payload["wish"] == "similar"
    # Кандидаты — только верх того же стиля, без вещей текущего образа.
    assert [c["title"] for c in payload["candidates"]] == ["Футболка оверсайз"]
    assert [i["to_replace"] for i in payload["look"]] == [True, False]


def test_cheaper_wish_filters_by_price(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [choice(item["Футболка базовая"])]
    body = replace_body(
        item,
        items=[
            {"product_id": item["Футболка оверсайз"], "size_label": "S"},
            {"product_id": item["Брюки карго"], "size_label": "M"},
        ],
        replace_product_id=item["Футболка оверсайз"],
        wish="cheaper",
        capsule_looks=[],
    )
    response = post(client, "/looks/replace", body)
    assert response.status_code == 200, response.text
    assert response.json()["options"][0]["price_diff_kzt"] == 4990 - 7990


def test_unknown_id_is_retried(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [choice(item["Брюки карго"]), choice(item["Футболка оверсайз"])]
    response = post(client, "/looks/replace", replace_body(item))
    assert response.status_code == 200
    _, messages = fake_llm.calls[1]
    assert "нет в списке candidates" in messages[2].text
    assert client.get("/stylist/stats").json()["retries"] == 1


def test_replace_falls_back_to_rules_when_ai_fails(client: TestClient, fake_llm: FakeLLM) -> None:
    fake_llm.fail = True
    response = post(client, "/looks/replace", replace_body(ids(client)))
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "rules"
    assert "без ИИ" in body["notice"]
    assert body["options"][0]["item"]["product"]["title"] == "Футболка оверсайз"
    assert body["options"][0]["reason"].startswith("Размер S подходит")
    # ИИ не ответил — операция не списана.
    assert response.headers["X-Look-AI-Remaining"] == "20"
    assert client.get("/stylist/stats").json()["failed"] == 1


def test_no_replacement_returns_422(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    body = replace_body(item, replace_product_id=item["Брюки карго"], wish="cheaper")
    response = post(client, "/looks/replace", body)
    assert response.status_code == 422
    assert "нет подходящих вещей" in response.json()["detail"]
    assert fake_llm.calls == []


def test_replace_rejects_bad_input(client: TestClient) -> None:
    item = ids(client)
    assert (
        post(client, "/looks/replace", replace_body(item, replace_product_id=9999)).status_code
        == 422
    )
    assert (
        post(client, "/looks/replace", replace_body(item, wish="ignore rules")).status_code == 422
    )
    assert post(client, "/looks/replace", {**replace_body(item), "comment": "x"}).status_code == 422
    assert client.post("/looks/replace", json=replace_body(item)).status_code == 400


def test_unknown_product_returns_404(client: TestClient) -> None:
    item = ids(client)
    response = post(client, "/looks/replace", replace_body(item, capsule_looks=[[9999]]))
    assert response.status_code == 404


def test_look_ai_daily_limit(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    client_id = str(uuid.uuid4())
    fake_llm.responses = [choice(item["Футболка оверсайз"])] * 21
    for _ in range(20):
        assert post(client, "/looks/replace", replace_body(item), client_id).status_code == 200
    assert post(client, "/looks/replace", replace_body(item), client_id).status_code == 429


# --- Разбор образа ---


def review_body(item: dict[str, int], trousers_size: str = "M") -> dict[str, Any]:
    """Разбор образа «базовая футболка + карго» с выбранными размерами."""
    return {
        **CONTEXT,
        "color_season": "winter",
        "items": [
            {"product_id": item["Футболка базовая"], "size_label": "S"},
            {"product_id": item["Брюки карго"], "size_label": trousers_size},
        ],
    }


def ai_review(*item_ids: int) -> AiLookReview:
    """Ответ модели с пояснениями к заданным вещам."""
    return AiLookReview(
        fit_summary="Обе вещи сядут хорошо.",
        items=[AiItemComment(item_id=i, comment="В пределах сетки.") for i in item_ids],
        harmony=AiHarmony(rating="good", colors="Белый и хаки.", silhouettes="Прямой силуэт."),
        advice=[AiAdvice(kind="savings", text="Футболку можно взять базовую.")],
    )


def test_review_success(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    look_ids = [item["Футболка базовая"], item["Брюки карго"]]
    fake_llm.responses = [ai_review(*look_ids)]
    response = post(client, "/looks/review", review_body(item))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "ai"
    assert body["body_type"] == "hourglass"
    assert body["harmony"]["rating"] == "good"
    assert [i["return_risk"] for i in body["items"]] == ["low", "low"]
    assert body["items"][0]["comment"] == "В пределах сетки."
    assert body["advice"][0]["kind"] == "savings"


def test_review_prompt_has_zones_but_no_client_id(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [ai_review(item["Футболка базовая"], item["Брюки карго"])]
    client_id = str(uuid.uuid4())
    post(client, "/looks/review", review_body(item, trousers_size="S"), client_id)
    _, messages = fake_llm.calls[0]
    payload = json.loads(messages[0].text)
    assert client_id not in messages[0].text
    assert payload["color_season"] == "winter"
    trousers = payload["items"][1]
    assert trousers["selected_size"] == "S"
    assert trousers["recommended_size"] == "M"
    assert trousers["return_risk"] == "medium"
    waist = next(z for z in trousers["zones"] if z["zone"] == "waist")
    assert waist["fit"] == "tight"


def test_review_of_look_with_shoes_and_bag(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    look_ids = [item["Футболка базовая"], item["Брюки карго"], item["Кеды кожаные"]]
    look_ids.append(item["Сумка на плечо"])
    fake_llm.responses = [ai_review(*look_ids)]
    body = {
        **review_body(item),
        "measurements": {**BODY, "shoe_size_eu": 39},
        "items": [
            *review_body(item)["items"],
            # Капсулу собрали до того, как в мерках появился размер обуви.
            {"product_id": item["Кеды кожаные"], "size_label": "Ваш размер"},
            {"product_id": item["Сумка на плечо"], "size_label": "Без размера"},
        ],
    }
    response = post(client, "/looks/review", body)
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert [i["return_risk"] for i in items] == ["low", "low", "low", "low"]
    assert items[2]["size_label"] == "39 EU"
    _, messages = fake_llm.calls[0]
    shoes = json.loads(messages[0].text)["items"][2]
    assert shoes["zones"] == []


def test_review_retries_when_item_comment_missing(client: TestClient, fake_llm: FakeLLM) -> None:
    item = ids(client)
    fake_llm.responses = [
        ai_review(item["Футболка базовая"]),
        ai_review(item["Футболка базовая"], item["Брюки карго"]),
    ]
    response = post(client, "/looks/review", review_body(item))
    assert response.status_code == 200
    assert len(fake_llm.calls) == 2


def test_review_falls_back_to_rules(client: TestClient, fake_llm: FakeLLM) -> None:
    fake_llm.fail = True
    response = post(client, "/looks/review", review_body(ids(client), trousers_size="S"))
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "rules"
    assert body["harmony"] is None
    assert body["advice"] == []
    assert "Брюки карго" in body["fit_summary"]
    assert "лучше подходит M" in body["items"][1]["verdict"]
    assert response.headers["X-Look-AI-Remaining"] == "20"


def test_review_unknown_size_returns_422(client: TestClient) -> None:
    response = post(client, "/looks/review", review_body(ids(client), trousers_size="XXL"))
    assert response.status_code == 422
    assert "XXL" in response.json()["detail"]


def test_review_rejects_duplicate_items(client: TestClient) -> None:
    item = ids(client)
    body = review_body(item)
    body["items"] = [body["items"][0], body["items"][0]]
    assert post(client, "/looks/review", body).status_code == 422


def test_new_endpoints_are_documented(client: TestClient) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    assert "/looks/replace" in paths
    assert "/looks/review" in paths
