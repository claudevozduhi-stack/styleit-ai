// Локация-панорама вокруг фигуры: снимок места на «заземлённой» сфере, свет и отражения
// из той же панорамы и солнце, дающее тень. Параметры — в locations.ts.
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js'
import type { LocationAssets } from './locationAssets'
import { panoramaTurnDeg, sunLightPosition, turnedBearing, type PanoramaLook } from './locations'
import { SHADOW } from './studio'

const DEGREE = Math.PI / 180

/**
 * Радиус сферы фона (м): камера (не дальше 4 м от фигуры) всегда внутри, а земля снимка
 * плоская на десятки метров вокруг фигуры.
 */
const SKYBOX_RADIUS_M = 60
/** Земля снимка чуть ниже плоскости теней, чтобы они не мерцали на ней (м). */
const GROUND_DROP_M = 0.002

/**
 * Снимок места на сфере, низ которой расплющен в плоскую землю на высоте 0: фигура стоит на плитке или траве, а не висит в панораме. Фон уже приведён к экспозиции
 * сцены скриптом сборки, поэтому повторная тоновая кривая к нему не применяется.
 */
export function LocationBackdrop({ assets, look }: { assets: LocationAssets; look: PanoramaLook }) {
  const skybox = useMemo(() => {
    const mesh = new GroundedSkybox(assets.background, look.photoHeightM, SKYBOX_RADIUS_M)
    mesh.material.toneMapped = false
    mesh.position.y = look.photoHeightM - GROUND_DROP_M
    mesh.rotation.y = panoramaTurnDeg(look.facingDeg) * DEGREE
    // Фон рисуется первым: всё остальное ложится поверх него.
    mesh.renderOrder = -1
    return mesh
  }, [assets.background, look.photoHeightM, look.facingDeg])
  useEffect(
    () => () => {
      // Текстура остаётся в кэше запроса: её снова возьмут при возврате к этой локации.
      skybox.geometry.dispose()
      skybox.material.dispose()
    },
    [skybox],
  )
  return <primitive object={skybox} />
}

/**
 * Рассеянный свет и отражения из панорамы места: кожа и ткань освещены так же, как всё
 * вокруг на снимке (тёплый свет окон в лофте, зелёные рефлексы травы в парке).
 */
export function LocationEnvironment({
  assets,
  look,
}: {
  assets: LocationAssets
  look: PanoramaLook
}) {
  const scene = useThree((state) => state.scene)
  useEffect(() => {
    scene.environment = assets.lighting
    scene.environmentIntensity = look.environmentIntensity
    // Свет поворачивается вместе со снимком: окно в отражениях там же, где на фоне.
    scene.environmentRotation.set(0, panoramaTurnDeg(look.facingDeg) * DEGREE, 0)
    return () => {
      scene.environment = null
      scene.environmentRotation.set(0, 0, 0)
    }
  }, [scene, assets.lighting, look.environmentIntensity, look.facingDeg])
  return null
}

/** Расстояние от фигуры до направленного света (м): дальше любой её точки. */
const SUN_DISTANCE_M = 6
/** Половина стороны области тени (м): тень фигуры с наклонным светом целиком внутри. */
const SHADOW_HALF_SIZE_M = 2.5

/**
 * Солнце или свет окна: направленный свет с мягкой тенью. Панорама уже освещает фигуру со
 * всех сторон, этот свет добавляет только чёткий блик с яркой стороны и тень на земле.
 */
export function LocationSun({ look }: { look: PanoramaLook }) {
  const position = useMemo(
    () =>
      sunLightPosition(turnedBearing(look.sun, panoramaTurnDeg(look.facingDeg)), SUN_DISTANCE_M),
    [look.sun, look.facingDeg],
  )
  return (
    <directionalLight
      position={position}
      intensity={look.sunIntensity}
      castShadow
      shadow-mapSize-width={SHADOW.mapSize}
      shadow-mapSize-height={SHADOW.mapSize}
      shadow-camera-left={-SHADOW_HALF_SIZE_M}
      shadow-camera-right={SHADOW_HALF_SIZE_M}
      shadow-camera-top={SHADOW_HALF_SIZE_M}
      shadow-camera-bottom={-SHADOW_HALF_SIZE_M}
      shadow-camera-near={0.5}
      shadow-camera-far={SUN_DISTANCE_M * 2}
      shadow-bias={SHADOW.bias}
      shadow-normalBias={SHADOW.normalBias}
      shadow-radius={SHADOW.radius}
      shadow-blurSamples={SHADOW.blurSamples}
    />
  )
}
