"""Общие инструменты сетки для морфа «манекен»: типы массивов, соседи вершин, сглаживание."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

FloatArray = NDArray[np.float64]
IntArray = NDArray[np.int64]
BoolArray = NDArray[np.bool_]

# Фильтр Таубина: чередование шагов «сгладить» (λ) и «раздуть» (μ) — мелкие детали
# исчезают, крупная форма остаётся. При |μ| = λ фильтр нигде не усиливает форму: с |μ| > λ
# низкие частоты раздуваются на доли процента за шаг и за сотни шагов вытягиваются в шипы.
TAUBIN_LAMBDA = 0.5
TAUBIN_MU = -0.5


class Neighbourhood:
    """Соседи вершин по рёбрам сетки в виде пар (откуда, куда) для быстрых сумм numpy."""

    def __init__(self, triangles: IntArray, count: int) -> None:
        edges = np.concatenate(
            [triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]]
        )
        edges = np.unique(np.concatenate([edges, edges[:, ::-1]]), axis=0)
        self.source: IntArray = edges[:, 0]
        self.target: IntArray = edges[:, 1]
        self.degree: FloatArray = np.bincount(self.source, minlength=count).astype(
            float
        )
        self.count = count

    def laplacian(self, values: FloatArray) -> FloatArray:
        """Среднее соседей минус значение вершины (для скаляров и векторов)."""
        total = np.zeros((self.count,) + values.shape[1:])
        np.add.at(total, self.source, values[self.target])
        degree = np.maximum(self.degree, 1.0).reshape((-1,) + (1,) * (values.ndim - 1))
        return np.asarray(total / degree - values)

    def taubin(
        self, values: FloatArray, strength: FloatArray, steps: int
    ) -> FloatArray:
        """Сглаживание Таубина с силой strength (0 — вершина не двигается) за steps пар шагов."""
        result = values.copy()
        weight = strength.reshape((-1,) + (1,) * (values.ndim - 1))
        for _ in range(steps):
            result = result + TAUBIN_LAMBDA * weight * self.laplacian(result)
            result = result + TAUBIN_MU * weight * self.laplacian(result)
        return result


def ramp(values: FloatArray, start: float, full: float) -> FloatArray:
    """Плавный переход 0 → 1 между start и full (кубический, без изломов)."""
    share = np.clip((values - start) / (full - start), 0.0, 1.0)
    return np.asarray(share * share * (3.0 - 2.0 * share))
