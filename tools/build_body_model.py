"""Сборка анатомического тела для 3D-примерки из открытых данных MakeHuman (CC0 1.0).

Скрипт скачивает из репозитория MakeHuman (зафиксированный коммит) только данные:
базовую сетку тела, морф-цели и веса костей. Код MakeHuman (AGPL) не используется.
На выходе — компактный бинарный файл и JSON-описание для фронтенда:

    frontend/public/models/body-v2.bin
    frontend/public/models/body-v2.json

Что попадает в файл:
- вершины и треугольники группы «body» (без глаз, зубов, ресниц и вспомогательной геометрии);
- центры суставов (joint-*): по ним фронтенд находит уровни колена, локтя, плеча и т. д.;
- морфы: пол (поровну из трёх этнических вариантов, чтобы тело не изображало конкретную
  внешность, с подтянутым тонусом мышц — MUSCLE_TONE, доводкой лица и кистей —
  REFINEMENTS, пропорциями низа — LOWER_BODY, спортивным рельефом — ATHLETIC, мышцами мужской фигуры —
  MALE_MUSCLE — и сухими
  руками и ногами — SLIM_LIMBS), вес, обхваты груди, талии и бёдер; пропорции — обычные человеческие из
  MakeHuman, без «модельных» морфов;
- номер части тела для каждой вершины (туловище, голова, руки, ноги) — по весам костей;
- области кожи для шейдера (губы, кончики пальцев) — по весам мышцы рта и фаланг скелета
  MakeHuman: так губы окрашиваются без текстур;
- доли веса для позы (предплечье, кисть, пальцы, большой палец, голова) — по весам костей скелета MakeHuman:
  по ним фронтенд сгибает локти, разворачивает кисти ладонью к бедру, мягко сгибает пальцы
  и чуть опускает подбородок, как при линейном скиннинге;
- центры глаз и точки взгляда (joint-l-eye, joint-l-eye-target) и радиус глазного яблока:
  по ним фронтенд ставит собственные глаза, геометрия глаз MakeHuman не нужна.

Запуск из корня репозитория: python3 tools/build_body_model.py
Нужен только Python 3.12 без сторонних библиотек.
"""

from __future__ import annotations

import json
import struct
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

# Зафиксированный коммит MakeHuman: данные не поменяются без явного обновления.
MAKEHUMAN_COMMIT = "a8bc2d54ff0ac92e78ff71431b1023eda42bf482"
DATA_URL = (
    "https://raw.githubusercontent.com/makehumancommunity/makehuman/"
    f"{MAKEHUMAN_COMMIT}/makehuman/data"
)
ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "frontend" / "public" / "models"
CACHE_DIR = ROOT / "tools" / ".cache"
MODEL_NAME = "body-v2"
# Версия формата: 2 — добавлены доли веса для позы (poseWeights).
FORMAT_VERSION = 2

# Базовая сетка MakeHuman задана в дециметрах; фронтенд работает в сантиметрах.
UNIT_TO_CM = 10.0
# Шаг квантования смещений морфов: 0,01 см — точнее, чем видно на экране.
DELTA_STEP_CM = 0.01
# Сдвиги меньше этого порога отбрасываются, чтобы файл был компактнее.
DELTA_EPSILON_CM = 0.02

ETHNICITIES = ("african", "asian", "caucasian")
GENDERS = ("female", "male")
MEASURES = ("bust", "waist", "hips")
# Мышечный тонус: доля морфа «максимум мышц» MakeHuman поверх среднего тонуса. Подтянутая,
# но не массивная фигура: полный морф делал плечи и руки слишком объёмными, и манекен
# казался полным (обхваты груди, талии и бёдер всё равно подгоняются под мерки).
MUSCLE_TONE = {"female": 0.5, "male": 1.0}
# Пропорции низа у всех фигур (морфы MakeHuman и их доли): чуть меньше ягодицы и чуть больше
# мышц верха бедра — анатомичный рельеф, а не простое расширение ноги. Доли небольшие, чтобы
# фигура оставалась близкой к обычной. Обхват бёдер потом подгоняется под мерку, поэтому
# объём немного переходит из ягодиц в бёдра.
LOWER_BODY = {
    "buttocks/buttocks-volume-decr": 0.2,
    "armslegs/l-upperleg-muscle-incr": 0.2,
    "armslegs/r-upperleg-muscle-incr": 0.2,
}
# Спортивный рельеф у всех фигур (морфы MakeHuman и их доли): лёгкие мышцы плеча, предплечья,
# икр, дельт и широчайших, лёгкий V-силуэт корпуса. Доли малые: заметный рельеф добавлял
# рукам и икрам объём, и фигура выглядела тяжёлой. Бёдра и ягодицы задаёт LOWER_BODY. Обхваты
# груди, талии и бёдер потом подгоняются под мерки, поэтому меняется форма, а не размер.
ATHLETIC = {
    "armslegs/l-upperarm-muscle-incr": 0.15,
    "armslegs/r-upperarm-muscle-incr": 0.15,
    "armslegs/l-lowerarm-muscle-incr": 0.1,
    "armslegs/r-lowerarm-muscle-incr": 0.1,
    "armslegs/l-upperarm-shoulder-muscle-incr": 0.1,
    "armslegs/r-upperarm-shoulder-muscle-incr": 0.1,
    "armslegs/l-lowerleg-muscle-incr": 0.15,
    "armslegs/r-lowerleg-muscle-incr": 0.15,
    "torso/torso-muscle-dorsi-incr": 0.2,
    "torso/torso-vshape-incr": 0.1,
}
# Мышцы мужской фигуры поверх ATHLETIC (морфы MakeHuman и их доли): заметные плечи, бицепс,
# предплечья, бёдра, икры и грудные. Вместе с SLIM_LIMBS руки и ноги рельефные, но не толстые.
MALE_MUSCLE = {
    "armslegs/l-upperarm-muscle-incr": 0.7,
    "armslegs/r-upperarm-muscle-incr": 0.7,
    "armslegs/l-lowerarm-muscle-incr": 0.5,
    "armslegs/r-lowerarm-muscle-incr": 0.5,
    "armslegs/l-upperarm-shoulder-muscle-incr": 0.2,
    "armslegs/r-upperarm-shoulder-muscle-incr": 0.2,
    "armslegs/l-upperleg-muscle-incr": 0.45,
    "armslegs/r-upperleg-muscle-incr": 0.45,
    "armslegs/l-lowerleg-muscle-incr": 0.4,
    "armslegs/r-lowerleg-muscle-incr": 0.4,
    "torso/torso-muscle-pectoral-incr": 0.4,
}
# Ровнее ноги у всех фигур (морф MakeHuman и его доля): колени чуть меньше сводятся внутрь,
# загиб у колена мягче, а стойка прежняя (полная доля разводила колени наружу).
STRAIGHT_LEGS = {
    "armslegs/l-leg-valgus-decr": 0.2,
    "armslegs/r-leg-valgus-decr": 0.2,
}
# Сухие руки и ноги у всех фигур (морфы «меньше жира» MakeHuman и их доли): тоньше плечо,
# предплечье, бедро и икра, как у манекена в магазине. Обхват бёдер потом подгоняется под
# мерку, поэтому верх бедра у таза остаётся по мерке, а стройнее становится нога ниже.
SLIM_LIMBS = {
    "armslegs/l-upperarm-fat-decr": 0.6,
    "armslegs/r-upperarm-fat-decr": 0.6,
    "armslegs/l-lowerarm-fat-decr": 0.6,
    "armslegs/r-lowerarm-fat-decr": 0.6,
    "armslegs/l-upperleg-fat-decr": 0.3,
    "armslegs/r-upperleg-fat-decr": 0.3,
    "armslegs/l-lowerleg-fat-decr": 0.8,
    "armslegs/r-lowerleg-fat-decr": 0.8,
}
# Доводка лица и кистей у всех фигур (морфы MakeHuman и их доли): пальцы сведены вместе,
# а не растопырены, губы тоньше, верхнее веко чуть ниже — взгляд спокойный, а не испуганный.
REFINEMENTS = {
    "armslegs/l-hand-fingers-distance-decr": 1.0,
    "armslegs/r-hand-fingers-distance-decr": 1.0,
    "mouth/mouth-upperlip-volume-decr": 0.8,
    "mouth/mouth-lowerlip-volume-decr": 0.9,
    "eyes/l-eye-height2-decr": 0.5,
    "eyes/r-eye-height2-decr": 0.5,
}

# Части тела: номер в файле и признаки костей, которые к ней относятся.
PART_IDS = {
    "torso": 0,
    "head": 1,
    "leftArm": 2,
    "rightArm": 3,
    "leftLeg": 4,
    "rightLeg": 5,
}
ARM_BONES = ("upperarm", "lowerarm", "wrist", "finger", "metacarpal")
LEG_BONES = ("upperleg", "lowerleg", "foot", "toe")
TORSO_BONES = ("root", "spine", "pelvis", "clavicle", "shoulder", "breast", "neck")

# Суставы, нужные фронтенду для уровней тела.
JOINTS = (
    "neck",
    "head",
    "head-2",
    "jaw",
    "pelvis",
    "spine-1",
    "spine-2",
    "spine-3",
    "l-shoulder",
    "r-shoulder",
    "l-clavicle",
    "r-clavicle",
    "l-elbow",
    "r-elbow",
    "l-hand",
    "r-hand",
    "l-upper-leg",
    "r-upper-leg",
    "l-knee",
    "r-knee",
    "l-ankle",
    "r-ankle",
    "ground",
    "l-eye",
    "r-eye",
    "l-eye-target",
    "r-eye-target",
)

# Области кожи по весам костей: губы — круговая мышца рта, кончики пальцев — последние
# фаланги. Брови рисует шейдер по центрам глаз (frontend/src/features/fitting/skinShader.ts).
LIP_BONES = ("oris",)
FINGERTIP_BONES = ("finger1-3", "finger2-3", "finger3-3", "finger4-3", "finger5-3")

# Доли веса для позы. Предплечье — всё ниже локтя, кисть — всё ниже запястья, пальцы —
# фаланги без большого пальца (он не сгибается вместе с остальными); по большому пальцу
# фронтенд находит, куда смотрит ладонь.
FOREARM_BONES = ("lowerarm", "wrist", "metacarpal", "finger")
HAND_BONES = ("wrist", "metacarpal", "finger")
FINGER_BONES = ("finger2", "finger3", "finger4", "finger5")
THUMB_BONES = ("finger1",)
# Шея наклоняется вместе с головой плавно: нижний позвонок шеи на треть, средний на две
# трети, верхний целиком; кости лица и головы — целиком.
NECK_SHARES = {"neck01": 1 / 3, "neck02": 2 / 3, "neck03": 1.0}

Vec = tuple[float, float, float]


def fetch(relative: str) -> bytes:
    """Скачивает файл данных MakeHuman (с локальным кэшем, чтобы не качать повторно)."""
    cached = CACHE_DIR / MAKEHUMAN_COMMIT / relative
    if cached.exists():
        return cached.read_bytes()
    with urllib.request.urlopen(f"{DATA_URL}/{relative}", timeout=60) as response:
        data: bytes = response.read()
    cached.parent.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(data)
    return data


def parse_obj(text: str) -> tuple[list[Vec], dict[str, list[list[int]]]]:
    """Читает вершины и грани OBJ, сгруппированные по `g`."""
    vertices: list[Vec] = []
    faces: dict[str, list[list[int]]] = defaultdict(list)
    group = ""
    for line in text.splitlines():
        if line.startswith("v "):
            x, y, z = (float(value) for value in line.split()[1:4])
            vertices.append((x, y, z))
        elif line.startswith("g "):
            group = line.split()[1]
        elif line.startswith("f "):
            faces[group].append(
                [int(token.split("/")[0]) - 1 for token in line.split()[1:]]
            )
    return vertices, faces


def parse_target(text: str) -> dict[int, Vec]:
    """Читает морф-цель: строки «индекс dx dy dz» в единицах базовой сетки."""
    deltas: dict[int, Vec] = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        index, dx, dy, dz = line.split()
        deltas[int(index)] = (float(dx), float(dy), float(dz))
    return deltas


def load_target(relative: str) -> dict[int, Vec]:
    """Скачивает и разбирает одну морф-цель."""
    return parse_target(fetch(f"targets/{relative}").decode("utf-8"))


def average_targets(targets: list[dict[int, Vec]]) -> dict[int, Vec]:
    """Среднее нескольких морфов (каждый с весом 1/n)."""
    total: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for target in targets:
        for index, delta in target.items():
            for axis in range(3):
                total[index][axis] += delta[axis] / len(targets)
    return {index: (value[0], value[1], value[2]) for index, value in total.items()}


def add_targets(
    base: dict[int, Vec], extra: dict[int, Vec], share: float
) -> dict[int, Vec]:
    """Сумма морфов: base + share · extra."""
    total: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for target, weight in ((base, 1.0), (extra, share)):
        for index, delta in target.items():
            for axis in range(3):
                total[index][axis] += delta[axis] * weight
    return {index: (value[0], value[1], value[2]) for index, value in total.items()}


def joint_centers(
    vertices: list[Vec], faces: dict[str, list[list[int]]]
) -> dict[str, list[int]]:
    """Вершины каждого сустава: центр сустава — среднее этих вершин после морфов."""
    joints: dict[str, list[int]] = {}
    for name in JOINTS:
        group = faces.get(f"joint-{name}")
        if not group:
            raise ValueError(f"В сетке нет сустава joint-{name}")
        joints[name] = sorted({index for face in group for index in face})
    return joints


def part_of_bone(bone: str) -> str:
    """Часть тела, к которой относится кость скелета MakeHuman."""
    side = "left" if bone.endswith(".L") else "right" if bone.endswith(".R") else ""
    if side and any(bone.startswith(prefix) for prefix in ARM_BONES):
        return f"{side}Arm"
    if side and any(bone.startswith(prefix) for prefix in LEG_BONES):
        return f"{side}Leg"
    if any(bone.startswith(prefix) for prefix in TORSO_BONES):
        return "torso"
    return "head"


def vertex_parts(
    weights: dict[str, list[list[float]]], count: int
) -> tuple[list[int], list[float]]:
    """
    Часть тела каждой вершины по наибольшему суммарному весу костей и доля веса руки
    (по ней фронтенд опускает руки из A-позы, как при скиннинге).
    """
    by_part: list[dict[str, float]] = [defaultdict(float) for _ in range(count)]
    for bone, bone_weights in weights.items():
        part = part_of_bone(bone)
        for index, weight in bone_weights:
            vertex = int(index)
            if vertex < count:
                by_part[vertex][part] += weight
    parts: list[int] = []
    arm_share: list[float] = []
    for shares in by_part:
        total = sum(shares.values()) or 1.0
        best = max(shares, key=lambda name: shares[name]) if shares else "torso"
        parts.append(PART_IDS[best])
        arm = shares.get("leftArm", 0.0) + shares.get("rightArm", 0.0)
        arm_share.append(arm / total)
    return parts, arm_share


def bone_share(
    weights: dict[str, list[list[float]]], prefixes: tuple[str, ...], count: int
) -> list[float]:
    """Суммарный вес костей с именами на prefixes у каждой вершины сетки, не больше 1."""
    totals = [0.0] * count
    for bone, bone_weights in weights.items():
        if any(bone.startswith(prefix) for prefix in prefixes):
            for index, weight in bone_weights:
                if int(index) < count:
                    totals[int(index)] += weight
    return [min(total, 1.0) for total in totals]


def skin_regions(
    weights: dict[str, list[list[float]]], body_vertices: list[int]
) -> list[tuple[float, float]]:
    """Доли областей кожи (губы, кончики пальцев) у каждой вершины тела, 0..1."""
    count = max(body_vertices) + 1
    lips = bone_share(weights, LIP_BONES, count)
    tips = bone_share(weights, FINGERTIP_BONES, count)
    return [(lips[index], tips[index]) for index in body_vertices]


def head_share(weights: dict[str, list[list[float]]], count: int) -> list[float]:
    """Доля веса головы у каждой вершины: кости головы и лица плюс доли позвонков шеи."""
    totals = [0.0] * count
    for bone, bone_weights in weights.items():
        share = NECK_SHARES.get(bone, 1.0 if part_of_bone(bone) == "head" else 0.0)
        if share == 0.0:
            continue
        for index, weight in bone_weights:
            if int(index) < count:
                totals[int(index)] += weight * share
    return [min(total, 1.0) for total in totals]


def pose_weights(
    weights: dict[str, list[list[float]]], body_vertices: list[int]
) -> list[tuple[float, float, float, float, float]]:
    """Доли веса предплечья, кисти, пальцев, большого пальца и головы у вершин тела, 0..1."""
    count = max(body_vertices) + 1
    forearm = bone_share(weights, FOREARM_BONES, count)
    hand = bone_share(weights, HAND_BONES, count)
    fingers = bone_share(weights, FINGER_BONES, count)
    thumb = bone_share(weights, THUMB_BONES, count)
    head = head_share(weights, count)
    return [(forearm[i], hand[i], fingers[i], thumb[i], head[i]) for i in body_vertices]


def eye_radius_share(vertices: list[Vec], faces: dict[str, list[list[int]]]) -> float:
    """
    Радиус глазного яблока как доля расстояния между центрами глаз. Радиус берётся по
    вспомогательной сфере глаза MakeHuman (helper-l-eye); доля не зависит от масштаба тела.
    """
    eye = sorted({index for face in faces["helper-l-eye"] for index in face})
    center = [sum(vertices[i][axis] for i in eye) / len(eye) for axis in range(3)]
    radius = max(
        sum((vertices[i][axis] - center[axis]) ** 2 for axis in range(3)) ** 0.5
        for i in eye
    )
    joints = joint_centers(vertices, faces)
    centers = [
        [
            sum(vertices[i][axis] for i in joints[name]) / len(joints[name])
            for axis in range(3)
        ]
        for name in ("l-eye", "r-eye")
    ]
    between = (
        sum((centers[0][axis] - centers[1][axis]) ** 2 for axis in range(3)) ** 0.5
    )
    return radius / between


def joint_deltas(target: dict[int, Vec], joints: dict[str, list[int]]) -> list[Vec]:
    """Смещение центров суставов морфом: среднее смещение вершин сустава."""
    result: list[Vec] = []
    for name in JOINTS:
        indices = joints[name]
        sums = [0.0, 0.0, 0.0]
        for index in indices:
            delta = target.get(index, (0.0, 0.0, 0.0))
            for axis in range(3):
                sums[axis] += delta[axis] / len(indices)
        result.append((sums[0], sums[1], sums[2]))
    return result


def pack_target(
    target: dict[int, Vec],
    remap: dict[int, int],
    joints: dict[str, list[int]],
    body_count: int,
) -> bytes:
    """
    Упаковывает морф: число записей (uint32), индексы (uint16) и смещения (int16 × 3)
    в шагах DELTA_STEP_CM. Суставы идут виртуальными вершинами после вершин тела.
    """
    entries: list[tuple[int, Vec]] = []
    for source, delta in target.items():
        if source in remap:
            entries.append((remap[source], delta))
    for offset, delta in enumerate(joint_deltas(target, joints)):
        entries.append((body_count + offset, delta))
    packed_indices: list[int] = []
    packed_deltas: list[int] = []
    for index, delta in sorted(entries):
        scaled = [value * UNIT_TO_CM for value in delta]
        if max(abs(value) for value in scaled) < DELTA_EPSILON_CM:
            continue
        packed_indices.append(index)
        packed_deltas.extend(round(value / DELTA_STEP_CM) for value in scaled)
    count = len(packed_indices)
    data = struct.pack("<I", count)
    data += struct.pack(f"<{count}H", *packed_indices)
    data += struct.pack(f"<{count * 3}h", *packed_deltas)
    return data + b"\0" * (-len(data) % 4)


def build_targets() -> dict[str, dict[int, Vec]]:
    """Морфы, которые нужны фронтенду, в единицах базовой сетки."""
    targets: dict[str, dict[int, Vec]] = {}
    for gender in GENDERS:
        ethnic = [
            load_target(f"macrodetails/{e}-{gender}-young.target") for e in ETHNICITIES
        ]
        # Тонус и доводка входят в морф пола; вес и обхваты из мерок накладываются поверх
        # и подгоняются во фронтенде.
        muscle = load_target(
            f"macrodetails/universal-{gender}-young-maxmuscle-averageweight.target"
        )
        shaped = add_targets(average_targets(ethnic), muscle, MUSCLE_TONE[gender])
        for name, share in {
            **REFINEMENTS,
            **LOWER_BODY,
            **ATHLETIC,
            **SLIM_LIMBS,
            **STRAIGHT_LEGS,
        }.items():
            shaped = add_targets(shaped, load_target(f"{name}.target"), share)
        # У мужской фигуры мышцы рук и ног прибавляются к общим долям (те же морфы).
        for name, share in (MALE_MUSCLE if gender == "male" else {}).items():
            shaped = add_targets(shaped, load_target(f"{name}.target"), share)
        targets[f"{gender}"] = shaped
        for weight in ("min", "max"):
            targets[f"{gender}-weight-{weight}"] = load_target(
                f"macrodetails/universal-{gender}-young-averagemuscle-{weight}weight.target"
            )
    for measure in MEASURES:
        for direction in ("decr", "incr"):
            targets[f"{measure}-{direction}"] = load_target(
                f"measure/measure-{measure}-circ-{direction}.target"
            )
    return targets


def main() -> int:
    """Собирает тело и пишет файлы модели во frontend/public/models."""
    vertices, faces = parse_obj(fetch("3dobjs/base.obj").decode("utf-8"))
    body_faces = faces["body"]
    body_vertices = sorted({index for face in body_faces for index in face})
    remap = {source: target for target, source in enumerate(body_vertices)}
    triangles: list[tuple[int, int, int]] = []
    for face in body_faces:
        local = [remap[index] for index in face]
        for corner in range(1, len(local) - 1):
            triangles.append((local[0], local[corner], local[corner + 1]))
    positions = [vertices[index] for index in body_vertices]
    joints = joint_centers(vertices, faces)
    weights = json.loads(fetch("rigs/default_weights.mhw").decode("utf-8"))["weights"]
    parts, arm_share = vertex_parts(weights, len(vertices))
    body_parts = [parts[index] for index in body_vertices]
    body_arm_share = [arm_share[index] for index in body_vertices]
    regions = skin_regions(weights, body_vertices)
    pose = pose_weights(weights, body_vertices)
    targets = build_targets()

    count = len(body_vertices)
    joint_positions = []
    for name in JOINTS:
        indices = joints[name]
        joint_positions.append(
            tuple(
                sum(vertices[i][axis] for i in indices) / len(indices)
                for axis in range(3)
            )
        )
    all_positions = positions + joint_positions
    blob = bytearray()
    layout: dict[str, object] = {}
    blob += struct.pack(
        f"<{len(all_positions) * 3}f",
        *(v * UNIT_TO_CM for p in all_positions for v in p),
    )
    layout["positions"] = {"offset": 0, "count": len(all_positions)}
    offset = len(blob)
    flat = [index for triangle in triangles for index in triangle]
    blob += struct.pack(f"<{len(flat)}H", *flat)
    blob += b"\0" * (-len(blob) % 4)
    layout["indices"] = {"offset": offset, "count": len(flat)}
    offset = len(blob)
    blob += bytes(body_parts)
    blob += b"\0" * (-len(blob) % 4)
    layout["parts"] = {"offset": offset, "count": count}
    offset = len(blob)
    blob += bytes(round(share * 255) for share in body_arm_share)
    blob += b"\0" * (-len(blob) % 4)
    layout["armWeights"] = {"offset": offset, "count": count}
    offset = len(blob)
    blob += bytes(round(share * 255) for region in regions for share in region)
    blob += b"\0" * (-len(blob) % 4)
    layout["skinRegions"] = {"offset": offset, "count": count * 2}
    offset = len(blob)
    blob += bytes(round(share * 255) for shares in pose for share in shares)
    blob += b"\0" * (-len(blob) % 4)
    layout["poseWeights"] = {"offset": offset, "count": count * 5}
    target_layout: dict[str, int] = {}
    for name, target in targets.items():
        target_layout[name] = len(blob)
        blob += pack_target(target, remap, joints, count)
    header = {
        "version": FORMAT_VERSION,
        "source": {
            "project": "MakeHuman (makehumancommunity.org)",
            "commit": MAKEHUMAN_COMMIT,
            "license": "CC0 1.0 Universal",
        },
        "unit": "cm",
        "deltaStepCm": DELTA_STEP_CM,
        "vertexCount": count,
        "joints": list(JOINTS),
        "partIds": PART_IDS,
        "eyeRadiusShare": round(eye_radius_share(vertices, faces), 5),
        "layout": layout,
        "targets": target_layout,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"{MODEL_NAME}.bin").write_bytes(bytes(blob))
    (OUT_DIR / f"{MODEL_NAME}.json").write_text(
        json.dumps(header, indent=2), encoding="utf-8"
    )
    print(
        f"{MODEL_NAME}: {count} вершин, {len(triangles)} треугольников, {len(blob)} байт"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
