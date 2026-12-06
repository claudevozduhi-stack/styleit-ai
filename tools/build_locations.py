"""Сборка локаций 3D-примерки из панорам HDRI открытой библиотеки Poly Haven (CC0 1.0).

Каждая локация — одна панорама 4K (.hdr), из неё получаются три файла:
- фон: JPG 4096×2048 (sRGB), который сцена натягивает на «заземлённую» сферу
  (GroundedSkybox из three.js), чтобы манекен стоял на земле снимка;
- лёгкий фон: тот же кадр 2048×1024 для телефонов — весит в несколько раз меньше, а на
  маленьком экране разница в чёткости не видна;
- свет: маленькая панорама 512×256 (.hdr, линейные значения), из которой three.js строит
  рассеянный свет и отражения на манекене и ткани.

Обе картинки получают одинаковый частичный баланс белого (LocationSource.white_balance) и приводятся
к одной экспозиции: яркость панорамы делится на её среднюю
(геометрическую) яркость и умножается на KEY_VALUE · 2^ev. Фон проходит ту же кривую ACES,
что и рендер three.js, поэтому манекен, освещённый светом панорамы, и фон вокруг него
выглядят снятыми одной камерой.

Скрипт также находит направление на самый яркий участок неба (солнце или окно) и печатает
его: по нему в сцене ставится свет, дающий тень манекена (LOCATION_LOOKS в locations.ts).

Исходники — HDR с dl.polyhaven.org, контрольные суммы MD5 закреплены ниже: если файл на
сервере изменится, сборка остановится, а не подменит панораму молча.

Требуются numpy (BSD-3-Clause) и Pillow (MIT-CMU): pip install numpy pillow.
Запуск из корня репозитория: python3 tools/build_locations.py
"""

from __future__ import annotations

import hashlib
import math
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "frontend" / "public" / "locations"
CACHE_DIR = ROOT / "tools" / ".cache" / "polyhaven"
BASE_URL = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k"

# Размер фона: 4096 px — наибольшая сторона текстуры, которую гарантированно берут телефоны.
BACKGROUND_SIZE = (4096, 2048)
# Лёгкий фон для узких экранов (выбор размера — panoramaBackgroundUrl в locations.ts).
BACKGROUND_SMALL_SIZE = (2048, 1024)
# Размер панорамы света: для размытого отражённого света больше не нужно.
LIGHTING_SIZE = (512, 256)
# Средняя яркость кадра после экспозиции, как «серая карта» 18 % у фотографа.
KEY_VALUE = 0.18
JPEG_QUALITY = 84
# Доля самых ярких пикселей панорамы света, по которой ищется направление на солнце.
SUN_PIXEL_SHARE = 0.002

FloatImage = NDArray[np.float32]


@dataclass(frozen=True)
class LocationSource:
    """Панорама Poly Haven для локации, её MD5, поправка экспозиции (ступени, EV) и доля
    баланса белого: 1 — средний цвет панорамы становится серым, 0 — без поправки. Частичная
    поправка оставляет настроение места, но не красит вещи: цвет товара на манекене должен
    остаться узнаваемым (в лофте стены и пол рыжие, в парке всё отсвечивает зеленью)."""

    location: str
    asset: str
    md5: str
    exposure_ev: float
    white_balance: float


SOURCES = (
    LocationSource("street", "canary_wharf", "f6ec02a52a0e1eb0fa89b870122efd73", 0.0, 0.6),
    LocationSource("loft", "photo_studio_loft_hall", "eea88b864ed4133dcefc79880e8e4865", 0.3, 0.9),
    LocationSource("park", "meadow", "2b150c36618ab707a126308e55685907", -0.2, 0.8),
)


def fetch(asset: str, expected_md5: str) -> bytes:
    """Скачивает панораму 4K (с локальным кэшем) и проверяет её MD5."""
    file_name = f"{asset}_4k.hdr"
    cached = CACHE_DIR / file_name
    if cached.exists():
        data = cached.read_bytes()
    else:
        with urllib.request.urlopen(f"{BASE_URL}/{file_name}", timeout=300) as response:
            data = response.read()
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(data)
    actual = hashlib.md5(data).hexdigest()
    if actual != expected_md5:
        raise ValueError(f"{file_name}: MD5 {actual}, ожидался {expected_md5}")
    return data


def parse_header(data: bytes) -> tuple[int, int, int]:
    """Читает заголовок Radiance HDR: (высота, ширина, смещение начала пикселей)."""
    if not data.startswith(b"#?"):
        raise ValueError("Файл не в формате Radiance HDR")
    position = 0
    while True:
        end = data.index(b"\n", position)
        line = data[position:end]
        position = end + 1
        if line.startswith(b"FORMAT=") and line != b"FORMAT=32-bit_rle_rgbe":
            raise ValueError(f"Неподдерживаемый формат пикселей: {line.decode()}")
        if line == b"":
            break
    end = data.index(b"\n", position)
    size = data[position:end].split()
    if len(size) != 4 or size[0] != b"-Y" or size[2] != b"+X":
        raise ValueError("Ожидалась обычная ориентация строк (-Y +X)")
    return int(size[1]), int(size[3]), end + 1


def decode_scanline(buffer: NDArray[np.uint8], position: int, width: int) -> tuple[bytes, int]:
    """Распаковывает одну строку нового RLE-формата: четыре канала подряд, у каждого
    серии «повтор» (длина > 128) и «как есть». Возвращает RGBE-байты строки и новое смещение."""
    channels = bytearray()
    for _ in range(4):
        filled = 0
        while filled < width:
            count = int(buffer[position])
            position += 1
            if count > 128:
                count -= 128
                channels += bytes([buffer[position]]) * count
                position += 1
            else:
                channels += buffer[position : position + count].tobytes()
                position += count
            filled += count
    return bytes(channels), position


def decode_hdr(data: bytes) -> FloatImage:
    """Декодирует Radiance HDR (RGBE) в массив линейных RGB float32 размером H×W×3."""
    height, width, position = parse_header(data)
    buffer = np.frombuffer(data, dtype=np.uint8)
    rgbe = np.empty((height, width, 4), dtype=np.uint8)
    for row in range(height):
        is_rle = buffer[position] == 2 and buffer[position + 1] == 2 and buffer[position + 2] < 128
        if not is_rle:
            raise ValueError("Ожидалась панорама в RLE-формате Radiance")
        line, position = decode_scanline(buffer, position + 4, width)
        rgbe[row] = np.frombuffer(line, dtype=np.uint8).reshape(4, width).T
    exponent = rgbe[..., 3].astype(np.int32)
    scale = np.where(exponent > 0, np.ldexp(np.float32(1), exponent - 136), 0).astype(np.float32)
    return rgbe[..., :3].astype(np.float32) * scale[..., None]


def encode_hdr(image: FloatImage) -> bytes:
    """Кодирует линейный RGB в Radiance HDR без сжатия строк (HDRLoader three.js его читает)."""
    height, width, _ = image.shape
    brightest = np.max(image, axis=2)
    mantissa, exponent = np.frexp(brightest)
    factor = np.where(brightest > 1e-32, mantissa * 256 / np.maximum(brightest, 1e-32), 0)
    rgbe = np.zeros((height, width, 4), dtype=np.uint8)
    rgbe[..., :3] = np.clip(image * factor[..., None], 0, 255).astype(np.uint8)
    rgbe[..., 3] = np.where(brightest > 1e-32, exponent + 128, 0).astype(np.uint8)
    header = f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {height} +X {width}\n".encode()
    return header + rgbe.tobytes()


def luminance(image: FloatImage) -> FloatImage:
    """Яркость линейного RGB (коэффициенты Rec. 709)."""
    weights = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    return np.asarray(image @ weights, dtype=np.float32)


def solid_angle_weights(height: int) -> FloatImage:
    """Доля сферы на пиксель строки равнопромежуточной панорамы: у полюсов она меньше."""
    latitude = (0.5 - (np.arange(height, dtype=np.float32) + 0.5) / height) * math.pi
    return np.cos(latitude).astype(np.float32)


def white_balance(image: FloatImage, share: float) -> FloatImage:
    """Множители каналов RGB, приближающие средний цвет сферы к серому на долю share
    (как баланс белого фотоаппарата). Яркость среднего цвета не меняется."""
    weights = solid_angle_weights(image.shape[0])[:, None, None]
    mean = np.sum(image * weights, axis=(0, 1)) / (np.sum(weights) * image.shape[1])
    gray = float(luminance(mean[None, :])[0])
    full = gray / np.maximum(mean, 1e-6)
    gains = 1 + (full - 1) * share
    # Нормировка: яркость среднего цвета после поправки та же, что до неё.
    gains *= gray / float(luminance((mean * gains)[None, :])[0])
    return np.asarray(gains, dtype=np.float32)


def exposure_scale(image: FloatImage, exposure_ev: float) -> float:
    """Множитель экспозиции: средняя (геометрическая) яркость сферы → KEY_VALUE · 2^ev."""
    weights = np.broadcast_to(solid_angle_weights(image.shape[0])[:, None], image.shape[:2])
    log_mean = np.sum(np.log(luminance(image) + 1e-4) * weights) / np.sum(weights)
    return float(KEY_VALUE * 2**exposure_ev / math.exp(log_mean))


def downsample(image: FloatImage, size: tuple[int, int]) -> FloatImage:
    """Уменьшает панораму в целое число раз усреднением блоков (энергия света сохраняется)."""
    width, height = size
    factor_y, factor_x = image.shape[0] // height, image.shape[1] // width
    blocks = image[: height * factor_y, : width * factor_x]
    blocks = blocks.reshape(height, factor_y, width, factor_x, 3)
    return np.asarray(blocks.mean(axis=(1, 3)), dtype=np.float32)


# Матрицы ACES из шейдера three.js (tonemapping_pars_fragment): строки здесь — столбцы mat3
# там, поэтому цвет умножается на них справа.
ACES_INPUT = np.array(
    [[0.59719, 0.07600, 0.02840], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]],
    dtype=np.float32,
)
ACES_OUTPUT = np.array(
    [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]],
    dtype=np.float32,
)


def aces_film(values: FloatImage) -> FloatImage:
    """Кривая ACESFilmicToneMapping ровно как в three.js: светлые места мягко уходят в белый,
    а не обрезаются, и фон совпадает с тем, как рендер покажет манекен."""
    # three.js делит экспозицию на 0.6 перед кривой — повторяем.
    color = (values / 0.6) @ ACES_INPUT
    fitted = (color * (color + 0.0245786) - 0.000090537) / (
        color * (0.983729 * color + 0.4329510) + 0.238081
    )
    return np.clip(fitted @ ACES_OUTPUT, 0, 1).astype(np.float32)


def linear_to_srgb(values: FloatImage) -> FloatImage:
    """Линейные значения 0..1 → sRGB 0..1."""
    return np.where(
        values <= 0.0031308, values * 12.92, 1.055 * np.power(values, 1 / 2.4) - 0.055
    ).astype(np.float32)


def sun_direction(lighting: FloatImage) -> tuple[float, float, float]:
    """Направление на самый яркий участок панорамы (азимут и высота в градусах) и доля
    света сферы, приходящая из него. Углы — в системе three.js: высота от горизонта,
    азимут по кругу от оси +X к оси +Z (как у карты окружения)."""
    height, width, _ = lighting.shape
    weights = solid_angle_weights(height)[:, None]
    energy = luminance(lighting) * weights
    threshold = np.quantile(energy, 1 - SUN_PIXEL_SHARE)
    rows, columns = np.nonzero(energy >= threshold)
    bright = energy[rows, columns]
    elevation = (0.5 - (rows + 0.5) / height) * math.pi
    azimuth = ((columns + 0.5) / width - 0.5) * 2 * math.pi
    # Среднее направление ярких пикселей, взвешенное по их энергии.
    vector = np.array(
        [
            np.sum(bright * np.cos(elevation) * np.cos(azimuth)),
            np.sum(bright * np.sin(elevation)),
            np.sum(bright * np.cos(elevation) * np.sin(azimuth)),
        ]
    )
    vector /= np.linalg.norm(vector)
    sun_azimuth = math.degrees(math.atan2(vector[2], vector[0]))
    sun_elevation = math.degrees(math.asin(vector[1]))
    return sun_azimuth, sun_elevation, float(np.sum(bright) / np.sum(energy))


def build(source: LocationSource) -> None:
    """Собирает фон и свет одной локации и печатает направление на солнце."""
    panorama = decode_hdr(fetch(source.asset, source.md5))
    panorama *= white_balance(panorama, source.white_balance)
    panorama *= exposure_scale(panorama, source.exposure_ev)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size, suffix in ((BACKGROUND_SIZE, ""), (BACKGROUND_SMALL_SIZE, "-small")):
        background = linear_to_srgb(aces_film(downsample(panorama, size)))
        Image.fromarray(np.round(background * 255).astype(np.uint8)).save(
            OUT_DIR / f"{source.location}-background{suffix}.jpg",
            quality=JPEG_QUALITY,
            optimize=True,
        )
    lighting = downsample(panorama, LIGHTING_SIZE)
    (OUT_DIR / f"{source.location}-lighting.hdr").write_bytes(encode_hdr(lighting))
    azimuth, elevation, share = sun_direction(lighting)
    print(
        f"{source.location}: солнце азимут {azimuth:.1f}°, высота {elevation:.1f}°, "
        f"доля света {share:.2f}"
    )


def main() -> int:
    """Собирает все локации и печатает размер получившихся файлов."""
    for source in SOURCES:
        build(source)
    total = sum(path.stat().st_size for path in OUT_DIR.iterdir())
    print(f"Локации: {OUT_DIR} ({total // 1024} КБ)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
