// Сетка 3D-человека для сцены: тело манекена с шейдером кожи.
import type { MeshData } from '../avatar/loft'
import { hexToRgb, srgbToLinear } from './colors'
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
 * выглядит пушок и тонкий жир на коже. Рассеяние, тон и бельё — в шейдере.
 */
export function SkinMesh({ data, look }: { data: MeshData; look: SkinLook }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        // Новый материал при смене тона: так шейдер гарантированно собирается заново.
        key={look.skin}
        onBeforeCompile={(shader) =>
          patchSkinShader(shader, { underwear: linearRgb(UNDERWEAR_HEX) })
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
