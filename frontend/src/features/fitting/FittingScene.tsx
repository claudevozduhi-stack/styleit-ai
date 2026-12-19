// 3D-сцена примерочной: живой человек по меркам (тело MakeHuman, CC0, с шейдером кожи и
// глазами) и вещи слоями. Пока файл модели грузится или если он недоступен — процедурная
// фигура без лица.
// Загружается лениво (React.lazy), чтобы three.js не утяжелял остальные страницы.
import { Canvas, useThree } from '@react-three/fiber'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { PMREMGenerator } from 'three'
import { GarmentGroup } from './GarmentMeshes'
import { shadeOutfitUnderHems } from './hemShadow'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Measurements } from '../../types/body'
import type { MeshData } from '../avatar/loft'
import { smoothFace } from '../avatar/faceSmoothing'
import { smoothNeck } from '../avatar/neckSmoothing'
import { smoothModestyAreas } from '../avatar/modestySmoothing'
import { fitHuman, type FittedHuman } from '../avatar/humanFit'
import { humanMeshData } from '../avatar/humanMesh'
import type { HumanModel } from '../avatar/humanModel'
import { humanBodyModel } from '../avatar/humanSections'
import { underwearDistance } from '../avatar/underwear'
import { buildBodyModel, type BodyModel } from '../avatar/sections'
import { Hair } from './HairMeshes'
import { sceneHairMeshes } from './sceneHair'
import type { SceneAccessory } from './accessories/accessoryKinds'
import { Accessories } from './accessories/AccessoryMeshes'
import { accessoryPieces, catalogShoe, wearsHat } from './accessories/sceneAccessories'
import type { HairLook } from './useHairLook'
import { SkinMesh } from './HumanMeshes'
import { Shoes } from './ShoeMeshes'
import { shoeCasters, useSceneShoes } from './sceneShoes'
import { SKIN_TONES, type SkinTone } from './skinTone'
import { Cyclorama, FloorShadow } from './StudioMeshes'
import type { ColorMode } from './garment'
import { buildOutfit, type SceneGarment } from './layers'
import { bodyMeshes, outfitSceneData } from './scene'
import { CM_TO_M, SHADOW, SHADOW_TYPE } from './studio'
import { fadeFloorShadow, type ShaderSource } from './floorShadowFade'
import { loadLocationAssets, type LocationAssets } from './locationAssets'
import { LocationBackdrop, LocationEnvironment, LocationSun } from './LocationMeshes'
import { humanModelQuery } from './preload'
import { LOCATIONS, locationQueryKey, type FittingLocation, type PanoramaLook } from './locations'

/** Цвет за пределами циклорамы — как верх её стены. */
const BACKGROUND_HEX = '#f4f1ec'
/** Циклорама чуть ниже плоскости теней, чтобы они не мерцали на ней (см). */
const BACKDROP_DROP_CM = 0.1
/** Высота точки обзора (доля роста) и расстояние камеры (м). */
const CAMERA_TARGET_SHARE = 0.5
const CAMERA_DISTANCE_M = 2.75
/** Плоскость, принимающая тень фигуры (радиус, м), и плотность тени в студии. */
const SHADOW_FLOOR_RADIUS_M = 1.5
const STUDIO_SHADOW_OPACITY = 0.18

export interface FittingSceneProps {
  measurements: Measurements
  /** Вещи снизу вверх по слоям: низ или платье, верх, верхняя одежда. */
  garments: SceneGarment[]
  /** Обувь и аксессуары образа (головной убор, сумка, ремень, платок); по умолчанию нет. */
  accessories?: SceneAccessory[]
  colorMode: ColorMode
  /** Тон кожи. */
  skinTone: SkinTone
  /** Где стоит фигура: студия, улица, лофт или парк. */
  location: FittingLocation
  /** Причёска и цвет волос (null — цвет по тону кожи). */
  hair: HairLook
}

/** Пустой список аксессуаров: один объект, чтобы сетки не пересчитывались на каждом рендере. */
const NO_ACCESSORIES: SceneAccessory[] = []

/** Белые вершины тела: цвет кожи задаёт материал, вершины несут только затенение впадин. */
const BODY_VERTEX_COLOR = [1, 1, 1] as const

/** Тень на полу студии гаснет к дальнему краю (см. floorShadowFade.ts). */
function applyFloorShadowFade(shader: ShaderSource): void {
  Object.assign(shader, fadeFloorShadow(shader))
}

/** Вращение камеры вокруг фигуры; сдвиг отключён, приближение ограничено (до лица). */
function CameraControls({ targetY }: { targetY: number }) {
  const camera = useThree((state) => state.camera)
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, targetY, 0)
    controls.enablePan = false
    controls.minDistance = 0.45
    controls.maxDistance = 4
    controls.maxPolarAngle = Math.PI * 0.55
    controls.update()
    return () => controls.dispose()
  }, [camera, canvas, targetY])
  return null
}

/** Сила отражённого света «студии»: мягкие блики и тени в складках, как на фото. */
const ENVIRONMENT_INTENSITY = 0.4
/**
 * Размытие окружения: панели света «комнаты» не отражаются в ткани прямоугольными
 * бликами в клетку, остаётся только мягкий рассеянный свет.
 */
const ENVIRONMENT_BLUR = 0.4

/**
 * Окружение-«комната» из three.js (генерируется кодом, без внешних файлов): даёт
 * рассеянный отражённый свет со всех сторон, поэтому ткань и кожа выглядят объёмно.
 */
export function StudioEnvironment() {
  const renderer = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  useEffect(() => {
    const generator = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const target = generator.fromScene(room, ENVIRONMENT_BLUR)
    scene.environment = target.texture
    scene.environmentIntensity = ENVIRONMENT_INTENSITY
    room.dispose()
    generator.dispose()
    return () => {
      scene.environment = null
      target.dispose()
    }
  }, [renderer, scene])
  return null
}

/**
 * Портретный студийный свет: тёплый основной свет высоко сверху и почти по центру спереди —
 * тень фигуры на полу короткая, тени рук падают вниз и назад, а не тёмными пятнами на бёдра и колени; мягкая тень,
 * холодноватый заполняющий с другой стороны и контровой сзади — он отделяет силуэт и
 * волосы-брови от фона, как на fashion-съёмке. Рассеянный свет снизу тёплый, как от пола.
 */
export function StudioLights({ height }: { height: number }) {
  return (
    <>
      <hemisphereLight args={['#f4f6ff', '#d9c8b6', 0.5]} />
      <directionalLight
        position={[0.35, height + 3.4, 2.1]}
        color="#fff4e8"
        intensity={1.6}
        castShadow
        shadow-mapSize-width={SHADOW.mapSize}
        shadow-mapSize-height={SHADOW.mapSize}
        shadow-camera-left={-1.2}
        shadow-camera-right={1.2}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-0.2}
        shadow-bias={SHADOW.bias}
        shadow-normalBias={SHADOW.normalBias}
        shadow-radius={SHADOW.radius}
        shadow-blurSamples={SHADOW.blurSamples}
      />
      <directionalLight position={[-2, height * 0.8, 1.5]} color="#e8eeff" intensity={0.55} />
      <directionalLight position={[-0.6, height + 0.6, -2.5]} color="#fff8f0" intensity={0.9} />
    </>
  )
}

/**
 * Панорама выбранной локации. Пока файлы грузятся или если загрузка не удалась, сцена
 * остаётся в студии; состояние загрузки и ошибку показывает LocationSwitch по тому же ключу.
 */
function useLocationPlace(
  location: FittingLocation,
): { assets: LocationAssets; look: PanoramaLook } | null {
  const look = LOCATIONS[location].panorama
  const assets = useQuery({
    queryKey: locationQueryKey(location),
    queryFn: () => loadLocationAssets(look as PanoramaLook),
    enabled: look !== null,
    staleTime: Infinity,
    // Текстуры живут, пока открыта страница: повторный выбор локации не грузит их заново.
    gcTime: Infinity,
    retry: 1,
  })
  return look && assets.data ? { assets: assets.data, look } : null
}

/** Тело сцены: модель для одежды, сетки кожи и подогнанное тело для причёски. */
interface SceneBody {
  body: BodyModel
  bodyData: MeshData[]
  /** Подогнанное тело MakeHuman; у процедурной фигуры (без волос) — null. */
  fitted: FittedHuman | null
}

/**
 * Модель тела, его сетки и волосы: подогнанное тело MakeHuman с гладким лицом манекена
 * и без сосков и рельефа паха (avatar/modestySmoothing.ts),
 * если модель загружена, иначе процедурная фигура без волос.
 */
function sceneBody(measurements: Measurements, model: HumanModel | undefined): SceneBody {
  if (!model) {
    const body = buildBodyModel(measurements)
    return { body, bodyData: bodyMeshes(body), fitted: null }
  }
  const fitted = fitHuman(model, measurements)
  smoothModestyAreas(model, fitted)
  smoothNeck(model, fitted.positions)
  const face = smoothFace(model, fitted.positions)
  return {
    body: humanBodyModel(model, fitted),
    bodyData: [
      humanMeshData(
        model,
        fitted.positions,
        BODY_VERTEX_COLOR,
        underwearDistance(model, fitted, measurements.gender),
        face,
      ),
    ],
    fitted,
  }
}

/**
 * Сцена: свет, пол с мягкой тенью, человек, вещи и вращение камеры пальцем или мышью.
 * Стопы стоят прямо на полу.
 */
export default function FittingScene(props: FittingSceneProps) {
  const { measurements, garments, colorMode, skinTone, location, hair } = props
  const accessories = props.accessories ?? NO_ACCESSORIES
  const place = useLocationPlace(location)
  const human = useQuery(humanModelQuery())
  const {
    body,
    bodyData: bareBody,
    fitted,
  } = useMemo(() => sceneBody(measurements, human.data), [measurements, human.data])
  const outfit = useMemo(() => buildOutfit(body, garments, colorMode), [body, garments, colorMode])
  // Тень под подолом, манжетами и низом штанин ложится на тело и нижние слои.
  const { bodyData, garments: garmentData } = useMemo(
    () =>
      shadeOutfitUnderHems(
        bareBody,
        outfitSceneData(
          body,
          outfit.map((parts, index) => {
            const garment = garments[index] as SceneGarment
            return { parts, category: garment.category, title: garment.title }
          }),
        ),
      ),
    [body, bareBody, garments, outfit],
  )
  // Обувь к образу: пара из каталога или нейтральная, стопы манекена не босые.
  const shoe = useMemo(() => catalogShoe(accessories), [accessories])
  const shoes = useSceneShoes(body, garments, measurements.gender, shoe)
  // Волосы огибают надетые вещи (основные детали и воротники), а не уходят под них.
  const hairObstacles = useMemo(
    () =>
      garmentData.flatMap((data) =>
        [...data.meshes, ...data.collars].map((mesh) => mesh.positions),
      ),
    [garmentData],
  )
  const underHat = wearsHat(accessories)
  const hairData = useMemo(
    () =>
      human.data && fitted
        ? sceneHairMeshes(human.data, fitted, hair.style, hairObstacles, underHat)
        : [],
    [human.data, fitted, hair.style, hairObstacles, underHat],
  )
  // Головной убор садится по голове и причёске, ремень и сумка — поверх вещей.
  const accessoryData = useMemo(
    () =>
      accessoryPieces(
        { body, garments, outfit, hair: hairData.map((data) => data.positions) },
        accessories,
      ),
    [body, garments, outfit, hairData, accessories],
  )
  const casters = useMemo(
    () => [
      ...bodyData,
      ...garmentData.flatMap((data) => data.meshes),
      ...shoeCasters(shoes),
      ...accessoryData.map((piece) => piece.data),
    ],
    [bodyData, garmentData, shoes, accessoryData],
  )
  const look = SKIN_TONES[skinTone]
  const heightM = body.heightCm * CM_TO_M
  // Точка обзора у середины роста: фигура видна целиком, от стоп до макушки.
  const centerY = heightM * CAMERA_TARGET_SHARE
  return (
    <Canvas
      shadows={SHADOW_TYPE}
      camera={{ position: [0, centerY, CAMERA_DISTANCE_M], fov: 40 }}
      dpr={[1, 2]}
    >
      <color attach="background" args={[BACKGROUND_HEX]} />
      {place ? (
        <>
          <LocationBackdrop assets={place.assets} look={place.look} />
          <LocationEnvironment assets={place.assets} look={place.look} />
          <LocationSun look={place.look} />
        </>
      ) : (
        <>
          <StudioEnvironment />
          <StudioLights height={heightM} />
          <group scale={CM_TO_M} position={[0, -BACKDROP_DROP_CM * CM_TO_M, 0]}>
            <Cyclorama />
          </group>
        </>
      )}
      {/* В студии тень гаснет вдаль, как от софтбокса; на улице солнце даёт длинную ровную тень. */}
      <mesh key={place ? 'location' : 'studio'} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[SHADOW_FLOOR_RADIUS_M, 64]} />
        <shadowMaterial
          opacity={place?.look.shadowOpacity ?? STUDIO_SHADOW_OPACITY}
          onBeforeCompile={place ? undefined : applyFloorShadowFade}
        />
      </mesh>
      <group scale={CM_TO_M}>
        <FloorShadow casters={casters} />
        {bodyData.map((data, index) => (
          <SkinMesh key={`body-${index}`} data={data} look={look} />
        ))}
        <Shoes shoes={shoes} />
        <Hair meshes={hairData} style={hair.style} color={hair.color ?? look.hair} />
        <Accessories pieces={accessoryData} />
        {garmentData.map((data, index) => (
          <GarmentGroup
            key={`garment-${index}`}
            data={data}
            garment={garments[index] as SceneGarment}
            colorMode={colorMode}
          />
        ))}
      </group>
      <CameraControls targetY={centerY} />
    </Canvas>
  )
}
