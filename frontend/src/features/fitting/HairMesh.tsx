// Причёска 3D-человека в сцене: сетка из avatar/hair.ts и материал с шейдером волос.
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three'
import type { HairMeshData } from '../avatar/hair'
import { HAIR_PROGRAM_KEY, patchHairShader } from './hairShader'

/** Геометрия причёски: положения, нормали, направления прядей, край и доля света. */
function useHairGeometry(data: HairMeshData): BufferGeometry {
  const geometry = useMemo(() => {
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(data.positions, 3))
    result.setAttribute('normal', new BufferAttribute(data.normals, 3))
    result.setAttribute('tangent', new BufferAttribute(data.tangents, 4))
    result.setAttribute('hairEdge', new BufferAttribute(data.edge, 1))
    result.setAttribute('hairShade', new BufferAttribute(data.shade, 1))
    // Развёртка нужна шейдеру анизотропии three.js; рисунок прядей от неё не зависит.
    const count = data.positions.length / 3
    result.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2))
    result.setIndex(new BufferAttribute(data.indices, 1))
    return result
  }, [data])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/**
 * Волосы: шелковистые, с бликом поперёк прядей (анизотропия вдоль направления прядей)
 * и мягким ореолом по контуру (sheen), как у волос на фото.
 */
export function HairMesh({ data, color }: { data: HairMeshData; color: string }) {
  const geometry = useHairGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        onBeforeCompile={patchHairShader}
        customProgramCacheKey={() => HAIR_PROGRAM_KEY}
        color={color}
        roughness={0.5}
        metalness={0}
        specularIntensity={0.4}
        anisotropy={0.8}
        // Шероховатость больше поперёк прядей: блик ложится полосой поперёк, как на волосах.
        anisotropyRotation={Math.PI / 2}
        sheen={0.2}
        sheenRoughness={0.5}
        sheenColor={color}
        envMapIntensity={0.8}
        // Обе стороны: в просветах между кончиками видна тёмная внутренняя сторона пряди,
        // а не фон сквозь толщу каре.
        side={DoubleSide}
      />
    </mesh>
  )
}
