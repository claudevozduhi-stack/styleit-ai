"""Вежливая загрузка страниц магазинов.

Правила, которые соблюдает загрузчик:
  - перед первым запросом к сайту читается robots.txt; запрещённые адреса не открываются,
    а если robots.txt недоступен из-за ошибки сервера, сайт не трогается вовсе;
  - между запросами к одному сайту пауза не меньше MIN_DELAY_SECONDS и не меньше
    Crawl-delay из robots.txt;
  - User-Agent честно называет скрипт, браузер не изображается;
  - ответы 401, 403 и 429 означают, что сайт не хочет автоматических запросов: после
    MAX_BLOCKED_IN_ROW таких ответов подряд сайт до конца запуска больше не запрашивается.
    Капча, смена адресов и другие способы обхода защиты не используются.
"""

import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

USER_AGENT = "StyleItAI-PriceCheck/1.0 (student project; checks price and stock; obeys robots.txt)"
MIN_DELAY_SECONDS = 3.0
TIMEOUT_SECONDS = 20.0
MAX_BLOCKED_IN_ROW = 3
# Страница товара больше 5 МБ — это не страница товара; дальше не читаем.
MAX_PAGE_BYTES = 5 * 1024 * 1024
BLOCKING_CODES = {401, 403, 429}


class FetchStatus(StrEnum):
    """Итог загрузки страницы."""

    OK = "ok"
    NOT_FOUND = "not_found"  # 404 или 410: товар удалён с сайта
    BLOCKED = "blocked"  # сайт отказал автоматическим запросам
    DISALLOWED = "disallowed"  # адрес запрещён robots.txt
    ROBOTS_UNAVAILABLE = "robots_unavailable"  # robots.txt не получен: сайт не трогаем
    ERROR = "error"  # сеть, таймаут, ошибка сервера


@dataclass(frozen=True)
class FetchResult:
    """Ответ загрузчика: статус, HTML (только при OK) и код HTTP, если он был."""

    status: FetchStatus
    html: str | None = None
    http_code: int | None = None


@dataclass(frozen=True)
class RawResponse:
    """Сырой ответ транспорта: код HTTP и тело. Код 0 — ответа не было (ошибка сети)."""

    code: int
    body: str


Transport = Callable[[str], RawResponse]


def urllib_transport(url: str) -> RawResponse:
    """Настоящий транспорт: GET через urllib с честным User-Agent и ограничением размера."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            body = response.read(MAX_PAGE_BYTES).decode(charset, errors="replace")
            return RawResponse(response.status, body)
    except urllib.error.HTTPError as exc:
        return RawResponse(exc.code, "")
    except (urllib.error.URLError, TimeoutError, OSError):
        return RawResponse(0, "")


@dataclass
class _SiteState:
    """Что загрузчик знает об одном сайте за время запуска."""

    robots: RobotFileParser | None
    delay: float
    # Код ответа на robots.txt (0 — сеть): объясняет в отчёте, почему сайт не проверен.
    robots_code: int = 0
    last_request: float | None = None
    blocked_in_row: int = 0


@dataclass
class PoliteFetcher:
    """Загрузчик страниц, соблюдающий robots.txt, паузы и отказы сайта."""

    transport: Transport = urllib_transport
    sleep: Callable[[float], None] = time.sleep
    clock: Callable[[], float] = time.monotonic
    min_delay: float = MIN_DELAY_SECONDS
    _sites: dict[str, _SiteState] = field(default_factory=dict)

    def fetch(self, url: str) -> FetchResult:
        """Загружает страницу товара, если это разрешено, и сообщает итог."""
        site = self._site(url)
        if site.robots is None:
            return FetchResult(FetchStatus.ROBOTS_UNAVAILABLE, http_code=site.robots_code or None)
        if not site.robots.can_fetch(USER_AGENT, url):
            return FetchResult(FetchStatus.DISALLOWED)
        if site.blocked_in_row >= MAX_BLOCKED_IN_ROW:
            return FetchResult(FetchStatus.BLOCKED)
        response = self._get(site, url)
        if response.code in BLOCKING_CODES:
            site.blocked_in_row += 1
            return FetchResult(FetchStatus.BLOCKED, http_code=response.code)
        site.blocked_in_row = 0
        if response.code in {404, 410}:
            return FetchResult(FetchStatus.NOT_FOUND, http_code=response.code)
        if response.code != 200:
            return FetchResult(FetchStatus.ERROR, http_code=response.code or None)
        return FetchResult(FetchStatus.OK, html=response.body, http_code=200)

    def is_site_closed(self, url: str) -> bool:
        """True, если сайт этого адреса до конца запуска больше не запрашивается."""
        state = self._sites.get(_origin(url))
        return state is not None and state.blocked_in_row >= MAX_BLOCKED_IN_ROW

    def _site(self, url: str) -> _SiteState:
        """Возвращает состояние сайта, при первом обращении читая его robots.txt."""
        origin = _origin(url)
        if origin not in self._sites:
            state = _SiteState(robots=None, delay=self.min_delay)
            response = self._get(state, f"{origin}/robots.txt")
            state.robots = _parse_robots(response)
            state.robots_code = response.code
            if state.robots is not None:
                crawl_delay = state.robots.crawl_delay(USER_AGENT)
                state.delay = max(self.min_delay, float(crawl_delay or 0))
            self._sites[origin] = state
        return self._sites[origin]

    def _get(self, site: _SiteState, url: str) -> RawResponse:
        """Выдерживает паузу после прошлого запроса к сайту и делает запрос."""
        if site.last_request is not None:
            wait = site.delay - (self.clock() - site.last_request)
            if wait > 0:
                self.sleep(wait)
        response = self.transport(url)
        site.last_request = self.clock()
        return response


def _origin(url: str) -> str:
    """Схема и хост адреса: https://www.lamoda.kz."""
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def _parse_robots(response: RawResponse) -> RobotFileParser | None:
    """Разбирает robots.txt. None — сайт трогать нельзя (сервер не ответил или ошибся).

    По стандарту RFC 9309 отсутствие robots.txt (404 и другие 4xx) разрешает всё, а ошибка
    сервера (5xx) или сети запрещает всё до следующей попытки. Отказ 401/403/429 мы
    толкуем строже стандарта: как запрет.
    """
    parser = RobotFileParser()
    if response.code in BLOCKING_CODES:
        # Отказ уже на robots.txt — сайт не хочет автоматических запросов.
        return None
    if response.code == 200:
        parser.parse(response.body.splitlines())
        return parser
    if 400 <= response.code < 500:
        parser.parse([])
        return parser
    return None
