// Волосы 3D-фигуры в сцене: сетки причёски (avatar/hairMesh.ts) с материалом волос.
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Color, DoubleSide } from 'three'
import type { FittedHuman } from '../avatar/humanFit'
import type { HumanModel } from '../avatar/humanModel'
import type { HairMeshData } from '../avatar/hairGrid'
import { hairMeshes } from '../avatar/hairMesh'
import type { HairStyle } from '../avatar/hairStyles'
import { HAIR_PROGRAM_KEY, patchHairShader } from './hairShader'

/** Геометрия волос: оттенки прядей — цвета вершин, направление прядей — tangent. */
function useHairGeometry(data: HairMeshData): BufferGeometry {
  const geometry = useMemo(() => {
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(data.positions, 3))
    result.setAttribute('normal', new BufferAttribute(data.normals, 3))
    const colors = new Float32Array(data.shades.length * 3)
    data.shades.forEach((shade, vertex) => colors.set([shade, shade, shade], vertex * 3))
    result.setAttribute('color', new BufferAttribute(colors, 3))
    result.setAttribute('tangent', new BufferAttribute(data.tangents, 4))
    result.setIndex(new BufferAttribute(data.indices, 1))
    return result
  }, [data])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/**
 * Одна сетка волос. Материал: полуматовый с бликом вдоль прядей (anisotropy по tangent)
 * и мягким ореолом по краю (sheen), двусторонний — у прядей видна и изнанка.
 */
function HairMesh({ data, color }: { data: HairMeshData; color: string }) {
  const geometry = useHairGeometry(data)
  // Ореол чуть светлее самих волос: так выглядит свет, прошедший сквозь пряди.
  const sheenColor = useMemo(() => new Color(color).lerp(new Color('#ffffff'), 0.35), [color])
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        onBeforeCompile={patchHairShader}
        customProgramCacheKey={() => HAIR_PROGRAM_KEY}
        vertexColors
        color={color}
        roughness={0.42}
        metalness={0}
        anisotropy={0.85}
        specularIntensity={0.6}
        sheen={0.45}
        sheenRoughness={0.5}
        sheenColor={sheenColor}
        envMapIntensity={0.6}
        side={DoubleSide}
      />
    </mesh>
  )
}

interface HairProps {
  model: HumanModel
  fitted: FittedHuman
  style: HairStyle
  /** Цвет волос (sRGB HEX). */
  color: string
  /** Вершины надетых вещей (см): пряди ложатся поверх одежды. */
  obstacles: Float32Array[]
}

/** Причёска на подогнанном теле; пересчитывается только при смене тела, причёски или вещей. */
export function Hair({ model, fitted, style, color, obstacles }: HairProps) {
  const meshes = useMemo(
    () => hairMeshes(model, fitted, style, obstacles),
    [model, fitted, style, obstacles],
  )
  return (
    <>
      {meshes.map((data, index) => (
        <HairMesh key={`${style.id}-${index}`} data={data} color={color} />
      ))}
    </>
  )
}
