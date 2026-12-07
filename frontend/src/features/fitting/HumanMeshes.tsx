// Сетки 3D-человека для сцены: тело с шейдером кожи и глаза.
import { useEffect, useMemo } from 'react'
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
} from 'three'
import type { EyePlacement } from '../avatar/humanEyes'
import type { MeshData } from '../avatar/loft'
import { hexToRgb, srgbToLinear } from './colors'
import { EYE_TEXTURE_HEIGHT, EYE_TEXTURE_WIDTH, eyeTexturePixels } from './eyeTexture'
import { SKIN_PROGRAM_KEY, patchSkinShader } from './skinShader'
import type { SkinLook } from './skinTone'
import { useGeometry } from './useGeometry'

/** Цвет белья: графитовый трикотаж, нейтральный к любой одежде и тону кожи. */
const UNDERWEAR_HEX = '#3a3a3d'

/** HEX-цвет → линейный RGB для uniform шейдера. */
function linearRgb(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex)
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)]
}

/**
 * Кожа: матовая, без лака, с лёгким бархатистым ореолом по краю силуэта (sheen) — так
 * выглядит пушок и тонкий жир на коже. Рассеяние, тон, губы и брови — в шейдере.
 */
export function SkinMesh({
  data,
  look,
  eyes,
}: {
  data: MeshData
  look: SkinLook
  eyes: EyePlacement[]
}) {
  const geometry = useGeometry(data)
  const [left, right] = eyes
  const eyeLook =
    left && right ? { left: left.center, right: right.center, radius: left.radius } : null
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        // Новый материал при смене тона или лица: цвета и брови задаются при сборке шейдера.
        key={`${look.skin}:${eyeLook?.left.join(',') ?? 'none'}`}
        onBeforeCompile={(shader) =>
          patchSkinShader(shader, {
            lips: linearRgb(look.lips),
            brows: linearRgb(look.brows),
            underwear: linearRgb(UNDERWEAR_HEX),
            eyes: eyeLook,
          })
        }
        customProgramCacheKey={() => SKIN_PROGRAM_KEY}
        vertexColors
        color={look.skin}
        roughness={0.62}
        metalness={0}
        specularIntensity={0.45}
        sheen={0.35}
        sheenRoughness={0.6}
        sheenColor="#ffe4d6"
        envMapIntensity={0.7}
      />
    </mesh>
  )
}

/** Сегменты сферы глаза: радужка остаётся круглой даже вблизи. */
const EYE_SEGMENTS = 48

/** Ось развёртки сферы, на которую приходится зрачок (строка 0 текстуры — нижний полюс). */
const PUPIL_AXIS = new Vector3(0, -1, 0)

/** Один глаз: влажная сфера с радужкой, повёрнутая по направлению взгляда. */
function Eye({ eye, texture }: { eye: EyePlacement; texture: DataTexture }) {
  const geometry = useMemo(
    () => new SphereGeometry(eye.radius, EYE_SEGMENTS, EYE_SEGMENTS / 2),
    [eye.radius],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  const rotation = useMemo(
    () => new Quaternion().setFromUnitVectors(PUPIL_AXIS, new Vector3(...eye.gaze)),
    [eye.gaze],
  )
  return (
    <mesh geometry={geometry} position={eye.center} quaternion={rotation}>
      {/* Влажная роговица: гладкий прозрачный лак даёт живой блик. */}
      <meshPhysicalMaterial
        map={texture}
        roughness={0.35}
        clearcoat={0.7}
        clearcoatRoughness={0.03}
        // Отражение окружения слабое: радужка видна своим цветом, а не серой плёнкой.
        envMapIntensity={0.35}
      />
    </mesh>
  )
}

/** Оба глаза с радужкой цвета тона. */
export function Eyes({ eyes, iris }: { eyes: EyePlacement[]; iris: string }) {
  const texture = useMemo(() => {
    const result = new DataTexture(
      eyeTexturePixels(hexToRgb(iris)),
      EYE_TEXTURE_WIDTH,
      EYE_TEXTURE_HEIGHT,
      RGBAFormat,
    )
    result.colorSpace = SRGBColorSpace
    // У DataTexture по умолчанию «ступенчатая» выборка: включаем сглаживание и мипмапы.
    result.magFilter = LinearFilter
    result.minFilter = LinearMipmapLinearFilter
    result.generateMipmaps = true
    result.needsUpdate = true
    return result
  }, [iris])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <>
      {eyes.map((eye, index) => (
        <Eye key={index} eye={eye} texture={texture} />
      ))}
    </>
  )
}
