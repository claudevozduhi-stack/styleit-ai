// Сетки фотостудии для сцены примерочной: бесшовная циклорама и мягкая контактная тень
// стоп на полу. Расчёты — в studio.ts.
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, LatheGeometry, Vector2 } from 'three'
import type { MeshData } from '../avatar/loft'
import { srgbToLinear } from './colors'
import {
  backdropShade,
  contactShadowGrid,
  cycloramaProfile,
  type ContactShadowOptions,
} from './studio'

/** Сегментов циклорамы по окружности: на краю кадра стена остаётся гладкой. */
const CYCLORAMA_SEGMENTS = 128

/**
 * Круглая бесшовная циклорама, как бумажный фон в фотостудии. Свет на ней не считается:
 * мягкий градиент задан цветами вершин, поэтому фон ровный на любом устройстве, а тень
 * манекена ложится сверху отдельной плоскостью (shadowMaterial).
 */
export function Cyclorama() {
  const geometry = useMemo(() => {
    const lathe = new LatheGeometry(
      cycloramaProfile().map(([radius, height]) => new Vector2(radius, height)),
      CYCLORAMA_SEGMENTS,
    )
    const positions = lathe.getAttribute('position')
    const colors = new Float32Array(positions.count * 3)
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      const radius = Math.hypot(positions.getX(vertex), positions.getZ(vertex))
      const shade = backdropShade(radius, positions.getY(vertex))
      // Цвета заданы в sRGB, а вершины three.js ждут линейные значения.
      colors.set(shade.map(srgbToLinear), vertex * 3)
    }
    lathe.setAttribute('color', new BufferAttribute(colors, 3))
    return lathe
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      {/* Сглаживание полос: на плавном градиенте 8 бит на канал иначе видны кольца. */}
      <meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} dithering />
    </mesh>
  )
}

interface ContactShadowProps {
  /** Точки, отбрасывающие тень, с высотой над плоскостью тени (см). */
  points: ReadonlyArray<readonly [number, number, number]>
  options: ContactShadowOptions
  /** Высота плоскости тени в координатах родителя (см). */
  height: number
}

/**
 * Мягкая контактная тень: тёмная полупрозрачная плёнка на поверхности, плотнее там, где
 * предмет почти касается её. Рисуется поверх поверхности, глубину не пишет.
 */
export function ContactShadow({ points, options, height }: ContactShadowProps) {
  const geometry = useMemo(() => {
    const grid = contactShadowGrid([...points], options)
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(grid.positions, 3))
    // Четыре канала цвета включают прозрачность вершин: чёрный с долей тени.
    const colors = new Float32Array(grid.darkness.length * 4)
    grid.darkness.forEach((value, vertex) => colors.set([0, 0, 0, value], vertex * 4))
    result.setAttribute('color', new BufferAttribute(colors, 4))
    result.setIndex(new BufferAttribute(grid.indices, 1))
    return result
  }, [points, options])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} position={[0, height, 0]} renderOrder={2}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/**
 * Контактная тень стоп и низа одежды на полу (см): квадрат вокруг центра сцены, точки
 * выше reach тень не дают.
 */
const FLOOR_SHADOW: ContactShadowOptions = {
  cells: 128,
  softness: 1.4,
  reach: 5,
  strength: 0.5,
  center: [0, 0],
  halfSize: 45,
}
/** Тень лежит чуть выше пола, чтобы не мерцать (см). */
const DECAL_LIFT_CM = 0.05

/** Все вершины сеток тела и одежды у пола — источники контактной тени. */
function shadowCasters(meshes: MeshData[]): Array<[number, number, number]> {
  const result: Array<[number, number, number]> = []
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.positions.length; index += 3) {
      const y = mesh.positions[index + 1] as number
      // Выше щиколотки тень на пол уже не падает: такие точки отбрасываются сразу.
      if (y > FLOOR_SHADOW.reach) continue
      result.push([mesh.positions[index] as number, y, mesh.positions[index + 2] as number])
    }
  }
  return result
}

/** Мягкая тень там, где стопы и низ одежды почти касаются пола. Координаты — сантиметры. */
export function FloorShadow({ casters }: { casters: MeshData[] }) {
  const points = useMemo(() => shadowCasters(casters), [casters])
  return <ContactShadow points={points} options={FLOOR_SHADOW} height={DECAL_LIFT_CM} />
}
