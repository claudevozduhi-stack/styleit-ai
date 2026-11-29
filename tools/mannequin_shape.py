"""Морф «витринный манекен» для тела MakeHuman: гладкая голова, грудь без сосков и сомкнутые пальцы.

Модуль вызывается из build_body_model.py. Все расчёты — в единицах базовой сетки MakeHuman
(дециметрах) на массивах numpy; на выходе — смещения вершин, которые фронтенд применяет
как обычный морф с весом 1. Сетка (треугольники) не меняется.

Что делает морф:
- голова: черты лица и уши растворяются в гладкой «яйцевидной» форме (mannequin_head.py);
- грудь: сосок с ареолой ложится на гладкую поверхность груди, объём груди не меняется;
- кисти: пальцы сводятся вместе, как у манекена, большой палец прижимается к ладони,
  ногти и суставы скругляются.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from mannequin_head import smooth_head
from mannequin_mesh import BoolArray, FloatArray, IntArray, Neighbourhood, ramp

# Соски: окно поиска (дм); сосок с ареолой заменяется гладкой поверхностью в радиусе CORE
# с плавным переходом до EDGE, поверхность подбирается по кольцу CORE..FIT_OUTER.
# FRONT_DEPTH отсекает вершины спины и рук, попавшие в тот же круг на виде спереди.
NIPPLE_Y = (2.5, 5.0)
NIPPLE_X = (0.4, 1.8)
NIPPLE_CORE = 0.13
NIPPLE_EDGE = 0.24
NIPPLE_FIT_OUTER = 0.32
NIPPLE_FRONT_DEPTH = 0.5
# Кисти: насколько сводятся пальцы (доля бокового отступа, убираемая к кончикам) и
# большой палец, сколько шагов скругления и с какой силой.
FINGER_CLOSE = 0.55
THUMB_CLOSE = 0.45
HAND_STEPS = 60
HAND_SMOOTH_STRENGTH = 0.6


@dataclass(frozen=True)
class HandShares:
    """Доли весов костей кисти у вершин одной руки (0..1)."""

    wrist: FloatArray
    fingers: FloatArray
    thumb: FloatArray
    middle_tip: FloatArray
    middle_base: FloatArray


def nipple_centers(positions: FloatArray, torso: BoolArray) -> list[FloatArray]:
    """Вершины сосков: у каждой стороны — самая выступающая вперёд точка груди."""
    centers = []
    for side in (1.0, -1.0):
        window = (
            torso
            & (positions[:, 1] > NIPPLE_Y[0])
            & (positions[:, 1] < NIPPLE_Y[1])
            & (positions[:, 0] * side > NIPPLE_X[0])
            & (positions[:, 0] * side < NIPPLE_X[1])
        )
        candidates = np.flatnonzero(window)
        centers.append(positions[candidates[np.argmax(positions[candidates, 2])]])
    return centers


def flatten_nipples(positions: FloatArray, torso: BoolArray) -> FloatArray:
    """
    Грудь без сосков. Перед грудью — почти «карта высот» z(x, y), поэтому по кольцу вокруг
    соска подбирается гладкая квадратичная поверхность, и сосок с ареолой ложатся на неё.
    Форма и объём груди при этом не меняются.
    """
    result = positions.copy()
    for center in nipple_centers(positions, torso):
        offset = positions[:, :2] - center[:2]
        distance = np.linalg.norm(offset, axis=1)
        front = torso & (positions[:, 2] > center[2] - NIPPLE_FRONT_DEPTH)
        ring = front & (distance > NIPPLE_CORE) & (distance < NIPPLE_FIT_OUTER)
        basis = np.column_stack(
            [
                np.ones(len(positions)),
                offset[:, 0],
                offset[:, 1],
                offset[:, 0] ** 2,
                offset[:, 0] * offset[:, 1],
                offset[:, 1] ** 2,
            ]
        )
        coefficients, *_ = np.linalg.lstsq(basis[ring], positions[ring, 2], rcond=None)
        blend = 1.0 - ramp(distance, NIPPLE_CORE, NIPPLE_EDGE)
        blend = np.where(front, blend, 0.0)
        result[:, 2] += blend * (basis @ coefficients - positions[:, 2])
    return result


def weighted_center(positions: FloatArray, weights: FloatArray) -> FloatArray:
    """Центр вершин с весами (ошибка, если у кости нет ни одной вершины)."""
    total = weights.sum()
    if total <= 0:
        raise ValueError("У кости кисти нет вершин: проверьте веса скелета MakeHuman")
    return np.asarray((positions * weights[:, None]).sum(axis=0) / total)


def hand_frame(
    positions: FloatArray, shares: HandShares
) -> tuple[FloatArray, FloatArray]:
    """
    Оси кисти: вдоль пальцев (от запястья к кончику среднего пальца) и поперёк ладони
    (в плоскости ладони, перпендикулярно пальцам). Плоскость ладони — по главным
    компонентам вершин пальцев.
    """
    wrist = weighted_center(positions, shares.wrist)
    along = weighted_center(positions, shares.middle_tip) - wrist
    along /= np.linalg.norm(along)
    hand = shares.fingers + shares.thumb > 0.5
    spread = positions[hand] - positions[hand].mean(axis=0)
    _, _, axes = np.linalg.svd(spread, full_matrices=False)
    palm_normal = axes[2]
    across = np.cross(palm_normal, along)
    across /= np.linalg.norm(across)
    return along, across


def close_fingers(positions: FloatArray, shares: HandShares) -> FloatArray:
    """
    Сводит пальцы одной руки: боковой отступ вершины пальца от средней линии кисти
    уменьшается тем сильнее, чем ближе вершина к кончику, — веер пальцев становится
    ладонью манекена. Большой палец так же прижимается к указательному.
    """
    along, across = hand_frame(positions, shares)
    base = weighted_center(positions, shares.middle_base)
    offsets = positions - base
    depth = offsets @ along
    lateral = offsets @ across
    tip_depth = float(np.max(depth[shares.fingers > 0.5]))
    share = np.clip(depth / tip_depth, 0.0, 1.0)
    result = positions.copy()
    finger_shift = -lateral * FINGER_CLOSE * share * shares.fingers
    result += finger_shift[:, None] * across
    thumb_base = float(np.min(depth[shares.thumb > 0.5]))
    thumb_share = np.clip((depth - thumb_base) / (tip_depth - thumb_base), 0.0, 1.0)
    thumb_shift = -lateral * THUMB_CLOSE * np.sqrt(thumb_share) * shares.thumb
    result += thumb_shift[:, None] * across
    return result


def mannequin_delta(
    positions: FloatArray,
    triangles: IntArray,
    head_share: FloatArray,
    torso: BoolArray,
    hands: list[HandShares],
) -> FloatArray:
    """Смещения вершин морфа «манекен» для тела positions (N × 3, дм)."""
    links = Neighbourhood(triangles, len(positions))
    shaped = smooth_head(positions, triangles, head_share, links)
    shaped = flatten_nipples(shaped, torso)
    hand_strength = np.zeros(len(positions))
    for shares in hands:
        shaped = close_fingers(shaped, shares)
        hand_strength = np.maximum(
            hand_strength, np.clip(shares.fingers + shares.thumb, 0, 1)
        )
    shaped = links.taubin(shaped, hand_strength * HAND_SMOOTH_STRENGTH, HAND_STEPS)
    return np.asarray(shaped - positions)
