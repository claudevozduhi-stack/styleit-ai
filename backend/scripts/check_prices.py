"""Сверка цен и наличия товаров каталога с сайтами магазинов.

Читает data/catalog/products.csv, открывает страницу каждого товара (см. пакет
scripts.price_check: robots.txt, паузы, без обхода защиты), обновляет цену, наличие
и дату проверки, пересчитывает дату сбора в stores.csv и пишет отчёт в Markdown.
Сам каталог в базе не меняется: после слияния обновлённого CSV база собирается
обычным импортом (scripts.import_catalog).

Запуск из папки backend/:
    python -m scripts.check_prices                          # все товары, CSV обновляется
    python -m scripts.check_prices --dry-run --sample 5     # 5 товаров каждого магазина
    python -m scripts.check_prices --report /tmp/report.md
"""

import argparse
import csv
import sys
from collections.abc import Callable
from datetime import date
from pathlib import Path

from scripts.import_catalog import DEFAULT_DATA_DIR
from scripts.price_check.extract import extract_offer
from scripts.price_check.fetch import FetchStatus, PoliteFetcher
from scripts.price_check.report import build_report
from scripts.price_check.update import (
    CheckResult,
    CsvRow,
    RowChange,
    apply_check,
    latest_dates_by_store,
)

Checker = Callable[[str], CheckResult]


def read_csv(path: Path) -> tuple[list[str], list[CsvRow]]:
    """Читает CSV: порядок колонок и строки."""
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        return list(reader.fieldnames or []), list(reader)


def write_csv(path: Path, columns: list[str], rows: list[CsvRow]) -> None:
    """Пишет CSV в том же виде, в каком его держит репозиторий (UTF-8, \\n, кавычки по нужде)."""
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def make_checker(fetcher: PoliteFetcher) -> Checker:
    """Склеивает загрузку и разбор страницы в одну проверку ссылки."""

    def check(url: str) -> CheckResult:
        fetched = fetcher.fetch(url)
        if fetched.status is FetchStatus.OK and fetched.html:
            return CheckResult(fetched, extract_offer(fetched.html))
        return CheckResult(fetched)

    return check


def pick_rows(rows: list[CsvRow], sample: int | None) -> set[int]:
    """Номера строк для проверки: все или первые sample товаров каждого магазина."""
    if sample is None:
        return set(range(len(rows)))
    taken: dict[str, int] = {}
    picked: set[int] = set()
    for index, row in enumerate(rows):
        if taken.get(row["store"], 0) < sample:
            taken[row["store"]] = taken.get(row["store"], 0) + 1
            picked.add(index)
    return picked


def check_rows(
    rows: list[CsvRow], picked: set[int], checker: Checker, today: date
) -> tuple[list[CsvRow], list[RowChange]]:
    """Проверяет выбранные строки; остальные возвращает без изменений."""
    updated: list[CsvRow] = []
    changes: list[RowChange] = []
    for index, row in enumerate(rows):
        if index not in picked:
            updated.append(row)
            continue
        change = apply_check(row, checker(row["product_url"]), today)
        print(f"[{index + 2}] {row['store']}: {change.outcome.value} ({change.detail})", flush=True)
        updated.append(change.row)
        changes.append(change)
    return updated, changes


def refresh_store_dates(stores_path: Path, products: list[CsvRow]) -> None:
    """Дата сбора магазина в stores.csv — самая поздняя дата проверки его товаров."""
    columns, stores = read_csv(stores_path)
    latest = latest_dates_by_store(products)
    for store in stores:
        store["collected_at"] = latest.get(store["name"], store["collected_at"])
    write_csv(stores_path, columns, stores)


def main(argv: list[str] | None = None, checker: Checker | None = None) -> int:
    """Точка входа командной строки. Возвращает код выхода процесса."""
    parser = argparse.ArgumentParser(description="Сверка цен каталога StyleIt AI с магазинами")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--sample", type=int, help="проверить только N товаров каждого магазина")
    parser.add_argument("--dry-run", action="store_true", help="не менять CSV")
    parser.add_argument("--report", type=Path, help="куда записать отчёт в Markdown")
    args = parser.parse_args(argv)

    products_path = args.data_dir / "catalog" / "products.csv"
    columns, rows = read_csv(products_path)
    if "in_stock" not in columns:
        columns.append("in_stock")
    for row in rows:
        # Старый CSV без колонки наличия: все товары считались доступными.
        row.setdefault("in_stock", "true")
    today = date.today()
    picked = pick_rows(rows, args.sample)
    updated, changes = check_rows(rows, picked, checker or make_checker(PoliteFetcher()), today)

    if not args.dry_run:
        write_csv(products_path, columns, updated)
        refresh_store_dates(args.data_dir / "catalog" / "stores.csv", updated)
    report = build_report(changes, today, args.dry_run)
    if args.report:
        args.report.write_text(report, encoding="utf-8")
    print(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
