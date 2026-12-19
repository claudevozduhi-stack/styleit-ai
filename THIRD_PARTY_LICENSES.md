# Сторонние компоненты и лицензии

Все используемые компоненты распространяются под разрешительными лицензиями.
Фото и текстов магазинов в проекте нет: каталог содержит только факты (название, цена, цвет,
размерная сетка, ссылка). Одежда генерируется нашим кодом. Единственная внешняя 3D-модель —
базовое тело MakeHuman (CC0, раздел «3D-данные» ниже); код MakeHuman (AGPL) не используется.
Фактура тканей — сканы Poly Haven (CC0, раздел «Текстуры тканей» ниже).

## 3D-данные

| Компонент | Автор | Лицензия | Ссылка |
|---|---|---|---|
| Базовая сетка тела (`3dobjs/base.obj`), морфы (`targets/macrodetails`, `targets/measure` и доводка формы из `targets/armslegs`, `buttocks`, `torso`, `eyes`, `mouth`) и веса скелета (`rigs/default_weights.mhw`) MakeHuman | MakeHuman Team и сообщество | CC0 1.0 Universal (public domain) | https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data |

Из этих данных скрипт `tools/build_body_model.py` собирает `frontend/public/models/body-v2.*`:
только тело (без зубов и волос), части тела, морфы пола (с тонусом мышц и доводкой лица и кистей, обычные человеческие пропорции), веса и обхватов, области кожи для
шейдера (губы и кончики пальцев — по весам скелета), доли веса для спокойной позы манекена (предплечье, кисть, пальцы, большой палец, голова — тоже по весам скелета), центры глаз и радиус глазного яблока
(по вспомогательной сфере глаза MakeHuman). Сами глаза, кожа, брови и причёска рисуются нашим кодом
без текстур.

## Текстуры тканей

Все материалы Poly Haven распространяются под CC0 1.0 Universal (public domain): https://polyhaven.com/license.
Берутся только карты нормалей и шероховатости (без цвета), JPG 1K, MD5 закреплены в скрипте.

| Ткань | Материал Poly Haven | Авторы | Лицензия | Ссылка |
|---|---|---|---|---|
| Трикотаж | Cotton Jersey | colormass (фото), Rico Cilliers (обработка) | CC0 1.0 | https://polyhaven.com/a/cotton_jersey |
| Гладкая ткань | Stretch Poplin | colormass (фото), Rico Cilliers (обработка) | CC0 1.0 | https://polyhaven.com/a/stretch_poplin |
| Деним | Denim Fabric 03 | colormass (фото), Rico Cilliers (обработка) | CC0 1.0 | https://polyhaven.com/a/denim_fabric_03 |
| Шерсть | Poly Wool Herringbone | colormass (фото), Rico Cilliers (обработка) | CC0 1.0 | https://polyhaven.com/a/poly_wool_herringbone |
| Кожа | Leather White | Rob Tuytel | CC0 1.0 | https://polyhaven.com/a/leather_white |

Скрипт `tools/build_fabric_textures.py` уменьшает карты до 512 px и сохраняет в
`frontend/public/textures/fabric-*.jpg` (около 400 КБ на все ткани). Для сборки нужен
Pillow (MIT-CMU, https://github.com/python-pillow/Pillow) — только инструмент разработчика,
в приложение не входит.

Скрипт `tools/build_body_model.py` работает на чистом Python 3.12, без сторонних библиотек.

## Панорамы локаций примерки

Панорамы HDRI Poly Haven, CC0 1.0 Universal (public domain): https://polyhaven.com/license.
Берутся файлы HDR 4K, MD5 закреплены в скрипте `tools/build_locations.py`.

| Локация | Панорама Poly Haven | Автор | Лицензия | Ссылка |
|---|---|---|---|---|
| Улица | Canary Wharf | Andreas Mischok | CC0 1.0 | https://polyhaven.com/a/canary_wharf |
| Лофт | Photo Studio Loft Hall | Sergej Majboroda | CC0 1.0 | https://polyhaven.com/a/photo_studio_loft_hall |
| Парк | Meadow | Sergej Majboroda | CC0 1.0 | https://polyhaven.com/a/meadow |

Скрипт делает из каждой панорамы фон JPG 4096×2048 и панораму света HDR 512×256
(`frontend/public/locations/`, около 6,5 МБ на три локации; файлы грузятся только при
выборе локации). Для сборки нужны numpy (BSD-3-Clause, https://github.com/numpy/numpy) и
Pillow (MIT-CMU, https://github.com/python-pillow/Pillow) — только инструменты разработчика,
в приложение не входят.

## Бэкенд (Python)

| Компонент | Лицензия | Ссылка |
|---|---|---|
| FastAPI | MIT | https://github.com/fastapi/fastapi |
| Starlette | BSD-3-Clause | https://github.com/encode/starlette |
| Uvicorn | BSD-3-Clause | https://github.com/encode/uvicorn |
| Pydantic, pydantic-settings | MIT | https://github.com/pydantic/pydantic |
| SQLAlchemy | MIT | https://github.com/sqlalchemy/sqlalchemy |
| Anthropic Python SDK (anthropic) | MIT (SDK; использование API — по коммерческим условиям Anthropic) | https://github.com/anthropics/anthropic-sdk-python |
| httpx2, jiter, distro, docstring-parser (зависимости anthropic) | BSD-3-Clause, MIT, Apache 2.0, MIT | https://pypi.org/project/httpx2/ |
| SlowAPI, limits | MIT | https://github.com/laurentS/slowapi |
| httpx | BSD-3-Clause | https://github.com/encode/httpx |
| SQLite | Public domain | https://sqlite.org/copyright.html |

## Фронтенд (JavaScript)

| Компонент | Лицензия | Ссылка |
|---|---|---|
| React, React DOM | MIT | https://github.com/facebook/react |
| React Router | MIT | https://github.com/remix-run/react-router |
| TanStack Query | MIT | https://github.com/TanStack/query |
| three.js | MIT | https://github.com/mrdoob/three.js |
| @react-three/fiber | MIT | https://github.com/pmndrs/react-three-fiber |
| Tailwind CSS | MIT | https://github.com/tailwindlabs/tailwindcss |
| Lucide (иконки) | ISC | https://github.com/lucide-icons/lucide |
| Vite | MIT | https://github.com/vitejs/vite |
| Шрифт Inter (Rasmus Andersson), пакет @fontsource-variable/inter — встраивается в сборку | SIL OFL 1.1 | https://github.com/rsms/inter, https://github.com/fontsource/font-files |

Полный список транзитивных зависимостей проверяется в CI: `npm run licenses` и `pip-licenses`.
