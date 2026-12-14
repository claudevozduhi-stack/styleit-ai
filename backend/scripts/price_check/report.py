"""Отчёт о проверке цен в Markdown: он же текст pull request с обновлением каталога."""

from collections import Counter
from datetime import date

from scripts.price_check.update import Outcome, RowChange

OUTCOME_LABELS: dict[Outcome, str] = {
    Outcome.CONFIRMED: "цена подтверждена",
    Outcome.PRICE_CHANGED: "цена изменилась",
    Outcome.OUT_OF_STOCK: "снят с продажи",
    Outcome.BACK_IN_STOCK: "снова в продаже",
    Outcome.SUSPICIOUS: "неправдоподобная цена, не применена",
    Outcome.UNVERIFIED: "не проверено",
}
# Разделы с таблицами товаров: то, что стоит просмотреть глазами перед слиянием.
DETAILED = (Outcome.PRICE_CHANGED, Outcome.OUT_OF_STOCK, Outcome.BACK_IN_STOCK, Outcome.SUSPICIOUS)


def _format_price(value: int | None) -> str:
    """10990 → «10 990 ₸»; None → «—»."""
    return "—" if value is None else f"{value:,}".replace(",", " ") + " ₸"


def _escape(text: str) -> str:
    """Экранирует символы, ломающие таблицу Markdown."""
    return text.replace("|", "\\|").replace("\n", " ")


def _table(changes: list[RowChange]) -> list[str]:
    """Таблица товаров одного раздела."""
    lines = ["| Товар | Цвет | Магазин | Было | Стало | Примечание |", "|---|---|---|---|---|---|"]
    for change in changes:
        row = change.row
        title = f"[{_escape(row['title'])}]({row['product_url']})"
        lines.append(
            f"| {title} | {_escape(row['color_name'])} | {_escape(row['store'])} | "
            f"{_format_price(change.old_price)} | {_format_price(change.new_price)} | "
            f"{_escape(change.detail)} |"
        )
    return lines


def _unverified_summary(changes: list[RowChange]) -> list[str]:
    """Сводка непроверенных товаров по магазинам и причинам — без длинного списка."""
    counts = Counter((c.row["store"], c.detail) for c in changes)
    return [f"- {store}: {detail} — {count}" for (store, detail), count in sorted(counts.items())]


def build_report(changes: list[RowChange], today: date, dry_run: bool) -> str:
    """Собирает отчёт: итоги, таблицы изменений и причины непроверенных товаров."""
    counts = Counter(change.outcome for change in changes)
    mode = " (пробный запуск, каталог не изменён)" if dry_run else ""
    lines = [f"## Сверка цен с магазинами — {today.isoformat()}{mode}", ""]
    lines.append(f"Проверено ссылок: {len(changes)}.")
    lines += [f"- {OUTCOME_LABELS[outcome]}: {counts[outcome]}" for outcome in Outcome]
    for outcome in DETAILED:
        group = [change for change in changes if change.outcome is outcome]
        if group:
            lines += ["", f"### {OUTCOME_LABELS[outcome].capitalize()}", "", *_table(group)]
    unverified = [change for change in changes if change.outcome is Outcome.UNVERIFIED]
    if unverified:
        lines += ["", "### Не проверено (оставлено без изменений)", ""]
        lines += _unverified_summary(unverified)
    lines += [
        "",
        "Скрипт открывает только ссылки из каталога, соблюдает robots.txt и паузы между "
        "запросами и не обходит защиту сайтов. Перед слиянием просмотрите таблицы выше.",
    ]
    return "\n".join(lines) + "\n"
