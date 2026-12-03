"""Изящная кисть витринного манекена из кисти MakeHuman.

Модуль вызывается из mannequin_shape.py. Расчёты — в единицах базовой сетки MakeHuman
(дециметрах) на массивах numpy; на выходе — новые положения вершин, сетка не меняется.

У MakeHuman пальцы расставлены веером, а большой палец отведён в сторону. У манекена пальцы
сомкнуты и почти параллельны, большой палец лежит вдоль ладони, а сама кисть тоньше и уже,
чем у живого человека. Поэтому:

- каждый палец (2–5) поворачивается к оси кисти: его средняя линия по ширине ладони
  становится параллельной оси, а основания пальцев немного сдвигаются друг к другу, —
  пальцы смыкаются, но своя толщина у каждого остаётся;
- большой палец поворачивается вокруг своего основания к оси кисти и к ладони;
- пальцы становятся тоньше к кончикам, а ладонь — тоньше от тыла к ладонной стороне.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from mannequin_mesh import FloatArray, ramp

# Насколько основания пальцев сдвигаются к средней линии кисти (доля бокового отступа)
# и какая доля веера убирается (1 — пальцы строго параллельны оси кисти).
KNUCKLE_PACK = 0.35
FAN_CLOSE = 1.0
# На какой длине перед основанием пальца поворот плавно нарастает (доля длины пальца).
FINGER_BLEND_SHARE = 0.6
# Большой палец: доля поворота к оси кисти, наклон цели к ладонной стороне (доля нормали)
# и какая доля вершин пальца от ладони считается его основанием (процентиль).
THUMB_TUCK = 0.9
THUMB_PALM_LEAN = 0.1
THUMB_BASE_PERCENTILE = 15
# Толщина большого пальца после утончения (доля).
THUMB_SLIM = 0.86
# Полоса у основания большого пальца (дм), на которой поворот плавно нарастает.
THUMB_BLEND_DM = 0.12
# Утончение: толщина и ширина пальцев у основания и у кончика (доли), толщина ладони.
FINGER_SLIM_BASE = 0.92
FINGER_SLIM_TIP = 0.78
PALM_SLIM = 0.86
# Доля веса кости, с которой вершина считается частью пальца для подбора его линии.
CORE_SHARE = 0.5


@dataclass(frozen=True)
class HandShares:
    """Доли весов костей кисти у вершин одной руки (0..1)."""

    wrist: FloatArray
    palm: FloatArray
    fingers: FloatArray
    thumb: FloatArray
    middle_tip: FloatArray
    middle_base: FloatArray
    # Отдельно каждый палец 2–5: от указательного к мизинцу.
    each_finger: tuple[FloatArray, ...]


@dataclass(frozen=True)
class HandFrame:
    """Оси кисти: вдоль пальцев, поперёк ладони, нормаль ладони; начало — основание среднего
    пальца, отдельно — центр запястья."""

    origin: FloatArray
    wrist: FloatArray
    along: FloatArray
    across: FloatArray
    normal: FloatArray

    def coordinates(self, positions: FloatArray) -> FloatArray:
        """Координаты вершин в осях кисти: (вдоль, поперёк, по нормали)."""
        offsets = positions - self.origin
        return np.column_stack(
            [offsets @ self.along, offsets @ self.across, offsets @ self.normal]
        )

    def shift(self, across: FloatArray, normal: FloatArray) -> FloatArray:
        """Смещения вершин в мировых осях по сдвигам поперёк ладони и по нормали."""
        return np.asarray(across[:, None] * self.across + normal[:, None] * self.normal)


def weighted_center(positions: FloatArray, weights: FloatArray) -> FloatArray:
    """Центр вершин с весами (ошибка, если у кости нет ни одной вершины)."""
    total = weights.sum()
    if total <= 0:
        raise ValueError("У кости кисти нет вершин: проверьте веса скелета MakeHuman")
    return np.asarray((positions * weights[:, None]).sum(axis=0) / total)


def hand_frame(positions: FloatArray, shares: HandShares) -> HandFrame:
    """
    Оси кисти: вдоль пальцев (от основания к кончику среднего пальца) и поперёк ладони —
    от указательного пальца к мизинцу, перпендикулярно оси. Ось поперёк берётся по самим
    пальцам, а не по главным компонентам: отведённый большой палец сбивал бы плоскость.
    """
    wrist = weighted_center(positions, shares.wrist)
    origin = weighted_center(positions, shares.middle_base)
    along = weighted_center(positions, shares.middle_tip) - origin
    along /= np.linalg.norm(along)
    index, pinky = shares.each_finger[0], shares.each_finger[-1]
    across = weighted_center(positions, pinky) - weighted_center(positions, index)
    across -= (across @ along) * along
    across /= np.linalg.norm(across)
    normal = np.cross(along, across)
    return HandFrame(
        origin=origin,
        wrist=wrist,
        along=along,
        across=across,
        normal=normal,
    )


def fit_line(depth: FloatArray, values: FloatArray) -> tuple[float, float]:
    """Прямая values ≈ a + b · depth по методу наименьших квадратов."""
    basis = np.column_stack([np.ones(len(depth)), depth])
    (intercept, slope), *_ = np.linalg.lstsq(basis, values, rcond=None)
    return float(intercept), float(slope)


def finger_shift(local: FloatArray, share: FloatArray) -> tuple[FloatArray, FloatArray]:
    """
    Сдвиг одного пальца поперёк ладони и по нормали: палец поворачивается к оси кисти и
    утончается вокруг своей средней линии. Возвращает сдвиги для всех вершин кисти.
    """
    core = share > CORE_SHARE
    depth = local[:, 0]
    knuckle = float(np.percentile(depth[core], 5))
    tip = float(depth[core].max())
    length = tip - knuckle
    lateral_a, lateral_b = fit_line(depth[core], local[core, 1])
    normal_a, normal_b = fit_line(depth[core], local[core, 2])
    centre_lateral = lateral_a + lateral_b * depth
    centre_normal = normal_a + normal_b * depth
    # Новая средняя линия: основание ближе к оси кисти, наклон веера почти убран.
    knuckle_lateral = lateral_a + lateral_b * knuckle
    target = knuckle_lateral * (1 - KNUCKLE_PACK) + lateral_b * (1 - FAN_CLOSE) * (
        depth - knuckle
    )
    blend = ramp(depth, knuckle - FINGER_BLEND_SHARE * length, knuckle)
    along_finger = np.clip((depth - knuckle) / length, 0.0, 1.0)
    slim = FINGER_SLIM_BASE + (FINGER_SLIM_TIP - FINGER_SLIM_BASE) * along_finger
    weight = share * blend
    across = weight * (
        (target - centre_lateral) + (slim - 1) * (local[:, 1] - centre_lateral)
    )
    normal = weight * (slim - 1) * (local[:, 2] - centre_normal)
    return np.asarray(across), np.asarray(normal)


def rotation_matrices(axis: FloatArray, angles: FloatArray) -> FloatArray:
    """Матрицы поворота вокруг единичной оси axis на углы angles (формула Родрига)."""
    cross = np.array(
        [[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]]
    )
    sin = np.sin(angles)[:, None, None]
    cos = np.cos(angles)[:, None, None]
    return np.asarray(np.eye(3) + sin * cross + (1 - cos) * (cross @ cross))


def tuck_thumb(
    positions: FloatArray, share: FloatArray, frame: HandFrame
) -> FloatArray:
    """
    Большой палец поворачивается вокруг своего основания к оси кисти: у MakeHuman он
    отведён почти поперёк ладони, у манекена лежит вдоль указательного пальца. Вершины
    поворачиваются на долю угла по весу кости, поэтому основание сгибается плавно.
    """
    core = share > CORE_SHARE
    points = positions[core]
    centre = points.mean(axis=0)
    _, _, axes = np.linalg.svd(points - centre, full_matrices=False)
    direction = axes[0]
    # Ось пальца направлена от основания к кончику: кончик дальше от запястья.
    reach = (points - centre) @ direction
    tip = points[np.argmax(reach)]
    root = points[np.argmin(reach)]
    if np.linalg.norm(tip - frame.wrist) < np.linalg.norm(root - frame.wrist):
        direction = -direction
        reach = -reach
    base = points[reach <= np.percentile(reach, THUMB_BASE_PERCENTILE)].mean(axis=0)
    target = frame.along + THUMB_PALM_LEAN * frame.normal
    target /= np.linalg.norm(target)
    axis = np.cross(direction, target)
    length = np.linalg.norm(axis)
    if length < 1e-9:
        return positions
    angle = np.arctan2(length, direction @ target) * THUMB_TUCK
    # Поворачивается только сам палец: вес кости плавно гаснет у основания, чтобы ладонь
    # и запястье с малой долей веса большого пальца не тянулись за ним.
    offsets = positions - base
    along_thumb = offsets @ direction
    weight = share * ramp(along_thumb, -THUMB_BLEND_DM, THUMB_BLEND_DM)
    turns = rotation_matrices(axis / length, angle * weight)
    turned = base + np.einsum("nij,nj->ni", turns, offsets)
    return slim_thumb(turned, weight)


def slim_thumb(positions: FloatArray, weight: FloatArray) -> FloatArray:
    """Большой палец тоньше: отступ от его оси уменьшается по весу пальца."""
    core = weight > CORE_SHARE
    points = positions[core]
    centre = points.mean(axis=0)
    _, _, axes = np.linalg.svd(points - centre, full_matrices=False)
    offsets = positions - centre
    radial = offsets - np.outer(offsets @ axes[0], axes[0])
    return np.asarray(positions - (1 - THUMB_SLIM) * weight[:, None] * radial)


def palm_shift(local: FloatArray, share: FloatArray) -> FloatArray:
    """Ладонь тоньше: отступ по нормали от средней плоскости ладони уменьшается."""
    core = share > CORE_SHARE
    middle = float(np.median(local[core, 2]))
    return np.asarray(share * (PALM_SLIM - 1) * (local[:, 2] - middle))


def refine_hand(positions: FloatArray, shares: HandShares) -> FloatArray:
    """Изящная кисть одной руки: пальцы сомкнуты и параллельны, кисть тоньше."""
    frame = hand_frame(positions, shares)
    local = frame.coordinates(positions)
    across = np.zeros(len(positions))
    normal = palm_shift(local, shares.palm)
    for share in shares.each_finger:
        finger_across, finger_normal = finger_shift(local, share)
        across += finger_across
        normal += finger_normal
    shaped = np.asarray(positions + frame.shift(across, normal))
    return tuck_thumb(shaped, shares.thumb, frame)
