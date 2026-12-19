"""Проверки сверки цен: разбор страниц, вежливая загрузка, правила обновления и запуск."""

import json
import shutil
from datetime import date
from pathlib import Path

import pytest

from scripts.check_prices import main, read_csv, write_csv
from scripts.price_check.extract import Availability, PageOffer, extract_offer, parse_price
from scripts.price_check.fetch import FetchResult, FetchStatus, PoliteFetcher, RawResponse
from scripts.price_check.update import CheckResult, Outcome, apply_check
from tests.conftest import FIXTURE_DATA

TODAY = date(2026, 12, 14)


def json_ld_page(payload: object, body: str = "") -> str:
    """Страница с одним блоком JSON-LD и произвольным текстом."""
    return (
        '<html><head><script type="application/ld+json">'
        f"{json.dumps(payload)}</script></head><body>{body}</body></html>"
    )


# --- extract ---------------------------------------------------------------------------


def test_json_ld_offer_with_availability() -> None:
    page = json_ld_page(
        {
            "@type": "Product",
            "offers": {
                "@type": "Offer",
                "price": "10990.00",
                "priceCurrency": "KZT",
                "availability": "https://schema.org/InStock",
            },
        }
    )
    assert extract_offer(page) == PageOffer(10990, Availability.IN_STOCK, "json-ld")


def test_json_ld_in_graph_with_offer_list_and_sold_out() -> None:
    product = {
        "@type": ["Product"],
        "offers": [{"price": 35690, "priceCurrency": "KZT", "availability": "SoldOut"}],
    }
    page = json_ld_page({"@graph": [{"@type": "BreadcrumbList"}, product]})
    assert extract_offer(page) == PageOffer(35690, Availability.OUT_OF_STOCK, "json-ld")


def test_json_ld_in_other_currency_is_ignored() -> None:
    page = json_ld_page({"@type": "Product", "offers": {"price": 25.99, "priceCurrency": "EUR"}})
    assert extract_offer(page).price_kzt is None


def test_meta_and_itemprop_fallbacks() -> None:
    meta = (
        '<meta property="product:price:amount" content="12 990">'
        '<meta property="product:price:currency" content="KZT">'
        '<meta property="product:availability" content="out of stock">'
    )
    assert extract_offer(meta) == PageOffer(12990, Availability.OUT_OF_STOCK, "meta")
    itemprop = '<span itemprop="price" content="7990"></span><link itemprop="availability" href="https://schema.org/OutOfStock">'
    assert extract_offer(itemprop) == PageOffer(7990, Availability.OUT_OF_STOCK, "itemprop")


def test_out_of_stock_text_counts_only_without_price() -> None:
    page_without_price = "<html><body><h1>Куртка</h1><p>Товаров нет в наличии</p></body></html>"
    assert extract_offer(page_without_price) == PageOffer(None, Availability.OUT_OF_STOCK, "text")
    # У доступного товара «нет в наличии» пишут у отдельных размеров — это не снятие с продажи.
    page_with_price = json_ld_page(
        {"@type": "Product", "offers": {"price": 9990, "priceCurrency": "KZT"}},
        body="<p>Размер XS: нет в наличии</p>",
    )
    assert extract_offer(page_with_price).availability is Availability.UNKNOWN


def test_text_inside_scripts_is_not_read() -> None:
    page = "<script>var label = 'нет в наличии';</script><p>Футболка</p>"
    assert extract_offer(page) == PageOffer(None, Availability.UNKNOWN, "none")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(10990, 10990), ("10990.00", 10990), ("10 990", 10990), ("10990.5", None), (0, None)],
)
def test_parse_price(raw: object, expected: int | None) -> None:
    assert parse_price(raw) == expected


# --- fetch -----------------------------------------------------------------------------


class FakeSite:
    """Подменяет сеть: ответы по адресам и журнал запросов и пауз."""

    def __init__(self, responses: dict[str, RawResponse]) -> None:
        self.responses = responses
        self.requested: list[str] = []
        self.slept: list[float] = []

    def transport(self, url: str) -> RawResponse:
        self.requested.append(url)
        return self.responses.get(url, RawResponse(200, "<html></html>"))

    def fetcher(self) -> PoliteFetcher:
        # Часы стоят на месте, поэтому каждая пауза видна целиком.
        return PoliteFetcher(transport=self.transport, sleep=self.slept.append, clock=lambda: 0.0)


ROBOTS = "https://shop.example/robots.txt"


def test_robots_disallow_and_crawl_delay() -> None:
    site = FakeSite({ROBOTS: RawResponse(200, "User-agent: *\nDisallow: /private\nCrawl-delay: 5")})
    fetcher = site.fetcher()
    assert fetcher.fetch("https://shop.example/private/1").status is FetchStatus.DISALLOWED
    assert fetcher.fetch("https://shop.example/p/1").status is FetchStatus.OK
    assert fetcher.fetch("https://shop.example/p/2").status is FetchStatus.OK
    assert "https://shop.example/private/1" not in site.requested
    # Пауза берётся из Crawl-delay, потому что он больше минимальных 3 секунд.
    assert site.slept == [5.0, 5.0]


def test_server_error_on_robots_closes_site() -> None:
    site = FakeSite({ROBOTS: RawResponse(503, "")})
    result = site.fetcher().fetch("https://shop.example/p/1")
    assert result == FetchResult(FetchStatus.ROBOTS_UNAVAILABLE, http_code=503)
    assert site.requested == [ROBOTS]


def test_site_is_left_alone_after_repeated_blocks() -> None:
    blocked = {f"https://shop.example/p/{n}": RawResponse(403, "") for n in range(5)}
    site = FakeSite({ROBOTS: RawResponse(404, ""), **blocked})
    fetcher = site.fetcher()
    statuses = [fetcher.fetch(f"https://shop.example/p/{n}").status for n in range(5)]
    assert statuses == [FetchStatus.BLOCKED] * 5
    # После трёх отказов подряд запросы прекращаются: защиту сайта не обходим.
    assert len(site.requested) == 1 + 3
    assert fetcher.is_site_closed("https://shop.example/p/9")


def test_not_found_page() -> None:
    site = FakeSite({"https://shop.example/p/1": RawResponse(410, "")})
    result = site.fetcher().fetch("https://shop.example/p/1")
    assert result == FetchResult(FetchStatus.NOT_FOUND, http_code=410)


# --- update ----------------------------------------------------------------------------

ROW = {"price_kzt": "10000", "in_stock": "true", "collected_at": "2026-11-01"}


def ok(price: int | None, availability: Availability = Availability.IN_STOCK) -> CheckResult:
    """Успешно загруженная страница с заданной ценой и наличием."""
    return CheckResult(
        FetchResult(FetchStatus.OK, "", 200), PageOffer(price, availability, "json-ld")
    )


def test_price_change_is_applied_with_date() -> None:
    change = apply_check(ROW, ok(8990), TODAY)
    assert change.outcome is Outcome.PRICE_CHANGED
    assert change.row == {"price_kzt": "8990", "in_stock": "true", "collected_at": "2026-12-14"}


def test_implausible_price_is_not_applied() -> None:
    change = apply_check(ROW, ok(1000), TODAY)
    assert change.outcome is Outcome.SUSPICIOUS
    assert change.row == ROW


def test_removed_page_and_shop_label_take_item_off_sale() -> None:
    removed = apply_check(
        ROW, CheckResult(FetchResult(FetchStatus.NOT_FOUND, http_code=404)), TODAY
    )
    assert removed.outcome is Outcome.OUT_OF_STOCK
    assert removed.row["in_stock"] == "false"
    sold_out = apply_check(ROW, ok(None, Availability.OUT_OF_STOCK), TODAY)
    assert sold_out.row == {"price_kzt": "10000", "in_stock": "false", "collected_at": "2026-12-14"}


def test_item_returns_to_sale_when_price_reappears() -> None:
    change = apply_check({**ROW, "in_stock": "false"}, ok(10000, Availability.UNKNOWN), TODAY)
    assert change.outcome is Outcome.BACK_IN_STOCK
    assert change.row["in_stock"] == "true"


def test_blocked_or_priceless_page_leaves_row_untouched() -> None:
    blocked = apply_check(ROW, CheckResult(FetchResult(FetchStatus.BLOCKED, http_code=403)), TODAY)
    priceless = apply_check(ROW, ok(None, Availability.UNKNOWN), TODAY)
    assert blocked.outcome is priceless.outcome is Outcome.UNVERIFIED
    assert blocked.row == priceless.row == ROW


# --- запуск целиком --------------------------------------------------------------------


def test_csv_roundtrip_keeps_file_byte_for_byte(tmp_path: Path) -> None:
    source = FIXTURE_DATA / "catalog" / "products.csv"
    columns, rows = read_csv(source)
    target = tmp_path / "products.csv"
    write_csv(target, columns, rows)
    assert target.read_bytes() == source.read_bytes()


def test_main_updates_csv_store_date_and_report(tmp_path: Path) -> None:
    data = tmp_path / "data"
    shutil.copytree(FIXTURE_DATA, data)
    report_path = tmp_path / "report.md"
    prices = {"https://example.com/p/1": 5490, "https://example.com/p/2": 7990}

    def fake_checker(url: str) -> CheckResult:
        if url in prices:
            return ok(prices[url])
        return CheckResult(FetchResult(FetchStatus.BLOCKED, http_code=403))

    code = main(["--data-dir", str(data), "--report", str(report_path)], checker=fake_checker)
    assert code == 0
    _, rows = read_csv(data / "catalog" / "products.csv")
    assert (rows[0]["price_kzt"], rows[0]["collected_at"]) == ("5490", date.today().isoformat())
    assert rows[2]["collected_at"] == "2026-11-24"  # не проверен — без изменений
    _, stores = read_csv(data / "catalog" / "stores.csv")
    assert stores[0]["collected_at"] == date.today().isoformat()
    report = report_path.read_text(encoding="utf-8")
    assert "цена изменилась: 1" in report and "не проверено: 5" in report


def test_dry_run_with_sample_changes_nothing(tmp_path: Path) -> None:
    data = tmp_path / "data"
    shutil.copytree(FIXTURE_DATA, data)
    before = (data / "catalog" / "products.csv").read_bytes()
    checked: list[str] = []

    def fake_checker(url: str) -> CheckResult:
        checked.append(url)
        return ok(1)

    assert main(["--data-dir", str(data), "--dry-run", "--sample", "2"], fake_checker) == 0
    assert checked == ["https://example.com/p/1", "https://example.com/p/2"]
    assert (data / "catalog" / "products.csv").read_bytes() == before
