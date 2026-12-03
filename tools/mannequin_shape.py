"""Морф «витринный манекен» для тела MakeHuman: гладкая голова, грудь без сосков и сомкнутые пальцы.

Модуль вызывается из build_body_model.py. Все расчёты — в единицах базовой сетки MakeHuman
(дециметрах) на массивах numpy; на выходе — смещения вершин, которые фронтенд применяет
как обычный морф с весом 1. Сетка (треугольники) не меняется.

Что делает морф:
- голова: черты лица и уши растворяются в гладкой «яйцевидной» форме (mannequin_head.py);
- грудь: сосок с ареолой ложится на гладкую поверхность груди, объём груди не меняется;
- кисти: пальцы смыкаются и становятся параллельными, большой палец ложится вдоль ладони,
  кисть тоньше и уже, ногти и суставы скругляются (mannequin_hand.py).
"""

from __future__ import annotations

import numpy as np
from mannequin_hand import HandShares, refine_hand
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
# Кисти: сколько шагов скругления после придания формы (mannequin_hand.py) и с какой силой.
HAND_STEPS = 60
HAND_SMOOTH_STRENGTH = 0.6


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
        shaped = refine_hand(shaped, shares)
        hand_strength = np.maximum(
            hand_strength, np.clip(shares.fingers + shares.thumb, 0, 1)
        )
    shaped = links.taubin(shaped, hand_strength * HAND_SMOOTH_STRENGTH, HAND_STEPS)
    return np.asarray(shaped - positions)
