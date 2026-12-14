"""Разбор HTML страницы товара: цена в тенге и наличие.

Источники перебираются от самого надёжного к менее надёжному:
  1. разметка schema.org Product в JSON-LD (<script type="application/ld+json">);
  2. мета-теги Open Graph / Facebook: product:price:amount, product:availability;
  3. микроразметка itemprop="price" и itemprop="availability".
Текст страницы для цены не используется: на ней бывают цены других товаров
(«с этим покупают»), и ошибиться легко. Фраза «нет в наличии» учитывается, только если
цены на странице нет совсем: у доступного товара так подписывают отдельные размеры.
"""

import json
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from enum import StrEnum
from html.parser import HTMLParser


class Availability(StrEnum):
    """Наличие товара по данным страницы."""

    IN_STOCK = "in_stock"
    OUT_OF_STOCK = "out_of_stock"
    UNKNOWN = "unknown"


@dataclass(frozen=True)
class PageOffer:
    """Что удалось извлечь со страницы. price_kzt=None — цена не найдена."""

    price_kzt: int | None
    availability: Availability
    # Откуда взята цена: json-ld, meta, itemprop или none — для отчёта о надёжности.
    source: str


# Значения schema.org/ItemAvailability: полный URL или короткое имя.
_OUT_OF_STOCK_VALUES = {"outofstock", "soldout", "discontinued"}
_IN_STOCK_VALUES = {"instock", "limitedavailability", "onlineonly", "instoreonly", "preorder"}
# Фразы, которыми магазины подписывают недоступный товар.
_OUT_OF_STOCK_TEXT = re.compile(r"нет\s+в\s+наличии|распродан|товар\s+закончился", re.IGNORECASE)


class _PageParser(HTMLParser):
    """Собирает JSON-LD, мета-теги и itemprop-атрибуты за один проход по HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.json_ld: list[str] = []
        self.meta: dict[str, str] = {}
        self.itemprops: dict[str, str] = {}
        self.text_chunks: list[str] = []
        self._in_json_ld = False
        self._skip_text = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """Запоминает нужные атрибуты и отмечает начало JSON-LD и служебных блоков."""
        values = {name.lower(): value or "" for name, value in attrs}
        if tag == "script" and values.get("type", "").lower() == "application/ld+json":
            self._in_json_ld = True
            self.json_ld.append("")
        elif tag in {"script", "style", "noscript", "template"}:
            self._skip_text += 1
        if tag == "meta":
            key = (values.get("property") or values.get("name") or "").lower()
            if key and "content" in values:
                self.meta.setdefault(key, values["content"])
        prop = values.get("itemprop", "").lower()
        if prop in {"price", "availability", "pricecurrency"}:
            value = values.get("content") or values.get("href") or ""
            if value:
                self.itemprops.setdefault(prop, value)

    def handle_endtag(self, tag: str) -> None:
        """Закрывает JSON-LD или служебный блок."""
        if tag == "script" and self._in_json_ld:
            self._in_json_ld = False
        elif tag in {"script", "style", "noscript", "template"} and self._skip_text:
            self._skip_text -= 1

    def handle_data(self, data: str) -> None:
        """Складывает содержимое JSON-LD и видимый текст страницы."""
        if self._in_json_ld:
            self.json_ld[-1] += data
        elif not self._skip_text:
            self.text_chunks.append(data)


def parse_price(raw: object) -> int | None:
    """Переводит цену из разметки в целые тенге: 10990, "10990.00", "10 990"."""
    if isinstance(raw, bool) or raw is None:
        return None
    text = re.sub(r"[\s  ]", "", str(raw)).replace(",", ".")
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    # Цены в тенге целые: "10990.00" допустимо, "10990.5" — признак чужой валюты или ошибки.
    if value <= 0 or value != value.to_integral_value():
        return None
    return int(value.to_integral_value())


def parse_availability(raw: object) -> Availability:
    """Переводит наличие из разметки в Availability.

    Понимает schema.org (https://schema.org/InStock, InStock) и Open Graph («in stock»,
    «out of stock», «out_of_stock»).
    """
    if not isinstance(raw, str) or not raw.strip():
        return Availability.UNKNOWN
    name = raw.strip().rstrip("/").rsplit("/", 1)[-1].lower()
    name = re.sub(r"[\s_-]", "", name)
    if name in _OUT_OF_STOCK_VALUES:
        return Availability.OUT_OF_STOCK
    if name in _IN_STOCK_VALUES:
        return Availability.IN_STOCK
    return Availability.UNKNOWN


def _walk_json(node: object) -> list[dict[str, object]]:
    """Возвращает все объекты JSON-LD, включая вложенные в @graph и списки."""
    found: list[dict[str, object]] = []
    if isinstance(node, list):
        for item in node:
            found.extend(_walk_json(item))
    elif isinstance(node, dict):
        found.append(node)
        found.extend(_walk_json(node.get("@graph")))
    return found


def _is_product(node: dict[str, object]) -> bool:
    """Проверяет, что объект JSON-LD описывает товар (@type Product или ProductGroup)."""
    kind = node.get("@type")
    kinds = kind if isinstance(kind, list) else [kind]
    return any(str(item).lower() in {"product", "productgroup"} for item in kinds)


def _offers_of(product: dict[str, object]) -> list[dict[str, object]]:
    """Предложения товара: offers может быть объектом, списком или AggregateOffer."""
    offers = product.get("offers")
    nodes = [node for node in _walk_json(offers) if node.get("@type") != "AggregateRating"]
    variants = product.get("hasVariant")
    for variant in _walk_json(variants):
        nodes.extend(_offers_of(variant))
    return nodes


def _offer_from_json_ld(blocks: list[str]) -> PageOffer | None:
    """Ищет первый товар с ценой в тенге среди блоков JSON-LD."""
    for block in blocks:
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        for product in filter(_is_product, _walk_json(data)):
            for offer in _offers_of(product):
                currency = str(offer.get("priceCurrency", "KZT")).upper()
                price = parse_price(offer.get("price", offer.get("lowPrice")))
                if price is not None and currency == "KZT":
                    availability = parse_availability(offer.get("availability"))
                    return PageOffer(price, availability, "json-ld")
    return None


def _offer_from_tags(parser: _PageParser) -> PageOffer | None:
    """Ищет цену в мета-тегах, затем в itemprop-атрибутах."""
    meta_currency = parser.meta.get("product:price:currency", "KZT").upper()
    meta_price = parser.meta.get("product:price:amount") or parser.meta.get("og:price:amount")
    if meta_price and meta_currency == "KZT" and (price := parse_price(meta_price)):
        availability = parse_availability(parser.meta.get("product:availability"))
        return PageOffer(price, availability, "meta")
    item_currency = parser.itemprops.get("pricecurrency", "KZT").upper()
    item_price = parser.itemprops.get("price")
    if item_price and item_currency == "KZT" and (price := parse_price(item_price)):
        availability = parse_availability(parser.itemprops.get("availability"))
        return PageOffer(price, availability, "itemprop")
    return None


def extract_offer(html: str) -> PageOffer:
    """Главная функция модуля: цена и наличие товара по HTML его страницы."""
    parser = _PageParser()
    parser.feed(html)
    parser.close()
    offer = _offer_from_json_ld(parser.json_ld) or _offer_from_tags(parser)
    if offer is not None:
        return offer
    text_says_out = bool(_OUT_OF_STOCK_TEXT.search(" ".join(parser.text_chunks)))
    availability = Availability.OUT_OF_STOCK if text_says_out else Availability.UNKNOWN
    return PageOffer(None, availability, "text" if text_says_out else "none")
