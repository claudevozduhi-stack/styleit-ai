"""ИИ-клиент приложения по умолчанию — Claude API с моделью из настроек."""

from app.ai.claude_client import ClaudeClient
from app.core.config import Settings
from app.main import create_app


def test_default_model_is_claude_haiku() -> None:
    assert Settings(_env_file=None).claude_model == "claude-haiku-5-5"


def test_app_uses_claude_client_without_key() -> None:
    # Без ключа приложение всё равно стартует: ошибка возникнет только при обращении к ИИ.
    app = create_app(Settings(_env_file=None, anthropic_api_key=""))
    assert isinstance(app.state.llm, ClaudeClient)
