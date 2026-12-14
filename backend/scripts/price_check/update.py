"""Применение результатов проверки к строкам products.csv.

Правила:
  - цена меняется, только если страница дала цену в тенге и она правдоподобна: не меньше
    MIN_PRICE_RATIO и не больше MAX_PRICE_RATIO от прежней. Иначе это скорее ошибка
    разбора (цена другого товара, другой валюты), и строка уходит в отчёт без изменений;
  - товар снимается с продажи (in_stock=false), если страница удалена (404/410) или
    магазин явно пишет, что товара нет; при цене на странице он снова становится доступным;
  - collected_at ставится на дату проверки только у подтверждённых товаров: это «цена на
    дату», которую видит пользователь;
  - всё, что проверить не удалось, остаётся как было.
"""

from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from scripts.price_check.extract import Availability, PageOffer
from scripts.price_check.fetch import FetchResult, FetchStatus

MIN_PRICE_RATIO = 0.3
MAX_PRICE_RATIO = 3.0

CsvRow = dict[str, str]


class Outcome(StrEnum):
    """Что случилось с товаром после проверки."""

    CONFIRMED = "confirmed"  # цена и наличие совпали
    PRICE_CHANGED = "price_changed"
    OUT_OF_STOCK = "out_of_stock"  # снят с продажи
    BACK_IN_STOCK = "back_in_stock"
    SUSPICIOUS = "suspicious"  # цена найдена, но неправдоподобна — не применена
    UNVERIFIED = "unverified"  # страница недоступна или без цены


@dataclass(frozen=True)
class CheckResult:
    """Ответ сайта по одной ссылке: итог загрузки и, если страница пришла, её разбор."""

    fetch: FetchResult
    offer: PageOffer | None = None


@dataclass(frozen=True)
class RowChange:
    """Изменение одной строки каталога для отчёта."""

    row: CsvRow
    outcome: Outcome
    old_price: int
    new_price: int | None
    # Почему товар не проверен или снят: статус загрузки, источник цены.
    detail: str


def _is_plausible(old_price: int, new_price: int) -> bool:
    """Новая цена в разумных пределах от прежней."""
    return MIN_PRICE_RATIO * old_price <= new_price <= MAX_PRICE_RATIO * old_price


def _decide(row: CsvRow, check: CheckResult) -> tuple[Outcome, int | None, str]:
    """Решает судьбу строки: итог, новая цена (если есть) и пояснение."""
    old_price = int(row["price_kzt"])
    was_in_stock = row.get("in_stock", "true").strip().lower() == "true"
    if check.fetch.status is FetchStatus.NOT_FOUND:
        return Outcome.OUT_OF_STOCK, None, f"страница удалена (HTTP {check.fetch.http_code})"
    offer = check.offer
    if check.fetch.status is not FetchStatus.OK or offer is None:
        code = check.fetch.http_code
        detail = check.fetch.status.value + (f" (HTTP {code})" if code else "")
        return Outcome.UNVERIFIED, None, detail
    if offer.availability is Availability.OUT_OF_STOCK:
        return Outcome.OUT_OF_STOCK, offer.price_kzt, f"магазин: нет в наличии ({offer.source})"
    if offer.price_kzt is None:
        return Outcome.UNVERIFIED, None, "цена на странице не найдена"
    if not _is_plausible(old_price, offer.price_kzt):
        return Outcome.SUSPICIOUS, offer.price_kzt, f"неправдоподобная цена ({offer.source})"
    if not was_in_stock:
        return Outcome.BACK_IN_STOCK, offer.price_kzt, offer.source
    if offer.price_kzt != old_price:
        return Outcome.PRICE_CHANGED, offer.price_kzt, offer.source
    return Outcome.CONFIRMED, offer.price_kzt, offer.source


def apply_check(row: CsvRow, check: CheckResult, today: date) -> RowChange:
    """Возвращает изменение строки; новая строка лежит в RowChange.row."""
    outcome, new_price, detail = _decide(row, check)
    old_price = int(row["price_kzt"])
    updated = dict(row)
    if outcome is Outcome.OUT_OF_STOCK:
        updated["in_stock"] = "false"
        updated["collected_at"] = today.isoformat()
        if new_price is not None and _is_plausible(old_price, new_price):
            updated["price_kzt"] = str(new_price)
    elif outcome in {Outcome.CONFIRMED, Outcome.PRICE_CHANGED, Outcome.BACK_IN_STOCK}:
        updated["price_kzt"] = str(new_price)
        updated["in_stock"] = "true"
        updated["collected_at"] = today.isoformat()
    return RowChange(updated, outcome, old_price, new_price, detail)


def latest_dates_by_store(rows: list[CsvRow]) -> dict[str, str]:
    """Самая поздняя дата проверки товаров каждого магазина (ISO-даты сравнимы как строки)."""
    latest: dict[str, str] = {}
    for row in rows:
        store = row["store"]
        latest[store] = max(latest.get(store, ""), row["collected_at"])
    return latest
