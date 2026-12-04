// Геометрия three.js из готовых массивов сетки (MeshData): общая для тела, ткани и швов.
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import type { MeshData } from '../avatar/loft'
import { srgbToLinear } from './colors'

/** Геометрия из готовых массивов; освобождается при смене данных. */
export function useGeometry(data: MeshData): BufferGeometry {
  const geometry = useMemo(() => {
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(data.positions, 3))
    result.setAttribute('normal', new BufferAttribute(data.normals, 3))
    // Цвета вершин заданы в sRGB, а свет считается в линейном пространстве.
    result.setAttribute('color', new BufferAttribute(data.colors.map(srgbToLinear), 3))
    result.setAttribute('uv', new BufferAttribute(data.uvs, 2))
    // Доля света лицевой и обратной стороны (изнанка); у тела и швов — полный свет.
    const cavity = data.cavity ?? new Float32Array((data.positions.length / 3) * 2).fill(1)
    result.setAttribute('cavity', new BufferAttribute(cavity, 2))
    // Стыки манекена: у вещей и процедурного тела их нет — маски нулевые.
    const count = data.positions.length / 3
    result.setAttribute(
      'seamDistance',
      new BufferAttribute(data.seams?.distances ?? new Float32Array(count * 3), 3),
    )
    result.setAttribute(
      'seamMask',
      new BufferAttribute(data.seams?.masks ?? new Float32Array(count * 3), 3),
    )
    result.setIndex(new BufferAttribute(data.indices, 1))
    return result
  }, [data])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}
