"""Гладкая «яйцевидная» голова витринного манекена из головы MakeHuman.

Идея: расстояние от центра головы до поверхности описывается гладкой функцией направления
(многочлен невысокой степени), и каждая вершина ставится на свой луч на этом расстоянии.
Нос, губы и уши растворяются, глазницы заполняются, а размер и силуэт головы остаются.

Сложность — «карманы» сетки: полость рта, глазницы под веками, ушные каналы, ноздри.
Их вершины лежат на тех же лучах, что и кожа снаружи, и после проекции перекрыли бы её
складками. Поэтому области лица и ушей раскладываются заново (раскладка Татта: край
закреплён, каждая внутренняя вершина — в среднем соседей). Сетка остаётся той же, карман —
это просто часть «шапочки» лица, и после раскладки его треугольники ложатся рядом,
без складок и перекрытий.
"""

from __future__ import annotations

import numpy as np
from mannequin_mesh import BoolArray, FloatArray, IntArray, Neighbourhood, ramp

# С какой доли веса кости головы вершина считается головой (ниже — шея, она не меняется)
# и с какой — головой целиком.
HEAD_SHARE_FROM = 0.3
HEAD_SHARE_FULL = 0.85
# Степень гладкой формы: 4 — «яйцо» без черт лица (как сферические гармоники до 4-й).
HEAD_DEGREE = 4
# Вершина скрыта в «кармане», если поверхность головы дальше по лучу хотя бы на столько (дм):
# так не срабатывают соседние треугольники той же поверхности.
HIDDEN_MIN_DEPTH = 0.01
# Области раскладки: ось и угловой радиус «шапочки» (лицо спереди, уши по бокам).
CAPS: tuple[tuple[tuple[float, float, float], float], ...] = (
    ((0.0, 0.0, 1.0), 60.0),
    ((1.0, 0.0, 0.0), 35.0),
    ((-1.0, 0.0, 0.0), 35.0),
)
# Точность и предел итераций решения системы раскладки (метод сопряжённых градиентов).
SOLVE_TOLERANCE = 1e-10
SOLVE_MAX_STEPS = 5000


def head_center(positions: FloatArray, head: BoolArray) -> FloatArray:
    """Центр головы — середина её габаритов."""
    return np.asarray((positions[head].min(axis=0) + positions[head].max(axis=0)) / 2)


def direction_basis(directions: FloatArray) -> FloatArray:
    """Многочлены от координат единичного направления до степени HEAD_DEGREE."""
    columns = [
        directions[:, 0] ** i * directions[:, 1] ** j * directions[:, 2] ** k
        for i in range(HEAD_DEGREE + 1)
        for j in range(HEAD_DEGREE + 1 - i)
        for k in range(HEAD_DEGREE + 1 - i - j)
    ]
    return np.column_stack(columns)


def hidden_head_vertices(
    positions: FloatArray, triangles: IntArray, head: BoolArray, center: FloatArray
) -> BoolArray:
    """
    Вершины карманов головы. Вершина скрыта, если луч от центра головы через неё дальше
    пересекает поверхность головы (пересечение луча с треугольниками — Мёллер — Трумбор).
    """
    head_triangles = triangles[head[triangles].all(axis=1)]
    corner = positions[head_triangles[:, 0]]
    edge_one = positions[head_triangles[:, 1]] - corner
    edge_two = positions[head_triangles[:, 2]] - corner
    hidden = np.zeros(len(positions), dtype=bool)
    for vertex in np.flatnonzero(head):
        direction = positions[vertex] - center
        direction /= np.linalg.norm(direction)
        across = np.cross(direction, edge_two)
        determinant = np.einsum("ij,ij->i", edge_one, across)
        valid = np.abs(determinant) > 1e-12
        inverse = np.where(valid, 1.0 / np.where(valid, determinant, 1.0), 0.0)
        offset = positions[vertex] - corner
        first = np.einsum("ij,ij->i", offset, across) * inverse
        normal = np.cross(offset, edge_one)
        second = normal @ direction * inverse
        distance = np.einsum("ij,ij->i", edge_two, normal) * inverse
        hit = valid & (first >= 0) & (second >= 0) & (first + second <= 1)
        hit &= distance > HIDDEN_MIN_DEPTH
        hit &= ~(head_triangles == vertex).any(axis=1)
        hidden[vertex] = bool(hit.any())
    return hidden


def grow_into(region: BoolArray, allowed: BoolArray, links: Neighbourhood) -> BoolArray:
    """Расширяет область по рёбрам сетки на все связанные с ней вершины из allowed."""
    result = region.copy()
    while True:
        touched = np.zeros(len(result), dtype=bool)
        touched[links.source[result[links.target]]] = True
        grown = result | (touched & allowed)
        if grown.sum() == result.sum():
            return result
        result = grown


def fill_holes(region: BoolArray, outside_seed: int, links: Neighbourhood) -> BoolArray:
    """
    Область без дыр: всё, что не связано с заведомо внешней вершиной outside_seed в обход
    области (например, горло за полостью рта), добавляется в область. Раскладка Татта
    без складок возможна только для области-«диска».
    """
    seed = np.zeros(len(region), dtype=bool)
    seed[outside_seed] = True
    outside = grow_into(seed, ~region, links)
    return np.asarray(~outside)


def solve_harmonic(
    values: FloatArray, inner: BoolArray, links: Neighbourhood
) -> FloatArray:
    """
    Раскладка Татта: значения внутренних вершин — среднее соседей, край закреплён.
    Система (степень · x − сумма соседей = вклад края) решается сопряжёнными градиентами.
    """
    fixed = np.where(inner[:, None], 0.0, values)

    def neighbour_sum(field: FloatArray) -> FloatArray:
        total = np.zeros_like(field)
        np.add.at(total, links.source, field[links.target])
        return total

    def apply(field: FloatArray) -> FloatArray:
        masked = np.where(inner[:, None], field, 0.0)
        return np.where(
            inner[:, None], links.degree[:, None] * masked - neighbour_sum(masked), 0.0
        )

    right = np.where(inner[:, None], neighbour_sum(fixed), 0.0)
    solution = np.where(inner[:, None], values, 0.0)
    residual = right - apply(solution)
    direction = residual.copy()
    norm = np.einsum("ij,ij->j", residual, residual)
    for _ in range(SOLVE_MAX_STEPS):
        if norm.max() < SOLVE_TOLERANCE:
            break
        product = apply(direction)
        step = norm / np.maximum(np.einsum("ij,ij->j", direction, product), 1e-30)
        solution += step * direction
        residual -= step * product
        new_norm = np.einsum("ij,ij->j", residual, residual)
        direction = residual + (new_norm / np.maximum(norm, 1e-30)) * direction
        norm = new_norm
    return np.where(inner[:, None], solution, values)


def cap_frame(axis: tuple[float, float, float]) -> FloatArray:
    """Ортонормированный базис (две оси плоскости и ось «шапочки»)."""
    forward = np.array(axis)
    helper = np.array([0.0, 1.0, 0.0])
    side = np.cross(helper, forward)
    side /= np.linalg.norm(side)
    return np.array([side, np.cross(forward, side), forward])


def untangle_cap(
    rays: FloatArray,
    outer: BoolArray,
    hidden: BoolArray,
    cap: tuple[tuple[float, float, float], float],
    links: Neighbourhood,
) -> tuple[FloatArray, BoolArray]:
    """
    Новые направления вершин одной «шапочки»: наружные вершины в пределах угла плюс
    связанные с ними карманы проецируются на плоскость перед головой и раскладываются.
    Возвращает направления и саму область (вместе с закрытыми дырами).
    """
    axis, angle = cap
    frame = cap_frame(axis)
    local = rays @ frame.T
    region = outer & (local[:, 2] > np.cos(np.radians(angle)))
    region = fill_holes(
        grow_into(region, hidden, links), int(np.argmin(local[:, 2])), links
    )
    outside = np.zeros(len(rays))
    np.add.at(outside, links.source, (~region).astype(float)[links.target])
    inner = region & (outside == 0)
    flat = local[:, :2] / np.maximum(local[:, 2:], 1e-3)
    flat = solve_harmonic(flat, inner, links)
    plane = np.column_stack([flat, np.ones(len(rays))]) @ frame
    plane /= np.linalg.norm(plane, axis=1)[:, None]
    return np.where(inner[:, None], plane, rays), region


def smooth_head(
    positions: FloatArray,
    triangles: IntArray,
    head_share: FloatArray,
    links: Neighbourhood,
) -> FloatArray:
    """Гладкая голова манекена с плавным переходом к шее (см. описание модуля)."""
    strength = ramp(head_share, HEAD_SHARE_FROM, HEAD_SHARE_FULL)
    core = strength > 0.99
    center = head_center(positions, core)
    hidden = hidden_head_vertices(positions, triangles, strength > 0, center)
    offsets = positions - center
    radius = np.linalg.norm(offsets, axis=1)
    rays = offsets / np.maximum(radius, 1e-9)[:, None]
    surface_points = core & ~hidden
    coefficients, *_ = np.linalg.lstsq(
        direction_basis(rays[surface_points]), radius[surface_points], rcond=None
    )
    for cap in CAPS:
        rays, region = untangle_cap(rays, core & ~hidden, hidden, cap, links)
        # Карманы и горло внутри «шапочки» целиком становятся поверхностью головы.
        strength = np.where(region, 1.0, strength)
    smooth_radius = radius + strength * (direction_basis(rays) @ coefficients - radius)
    return np.asarray(center + rays * smooth_radius[:, None])
