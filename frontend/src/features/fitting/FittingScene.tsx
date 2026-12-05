// 3D-сцена примерочной: анатомическое тело по меркам (MakeHuman, CC0) на витринной стойке
// и вещи слоями. Пока файл модели грузится или если он недоступен — процедурный манекен.
// Загружается лениво (React.lazy), чтобы three.js не утяжелял остальные страницы.
import { Canvas, useThree } from '@react-three/fiber'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { PMREMGenerator } from 'three'
import { GarmentGroup } from './GarmentMeshes'
import { shadeOutfitUnderHems } from './hemShadow'
import { useGeometry } from './useGeometry'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Measurements } from '../../types/body'
import type { MeshData } from '../avatar/loft'
import { fitHuman } from '../avatar/humanFit'
import { loadHumanModel } from '../avatar/humanLoader'
import { humanMeshData } from '../avatar/humanMesh'
import type { HumanModel } from '../avatar/humanModel'
import { humanBodyModel } from '../avatar/humanSections'
import { buildBodyModel, type BodyModel } from '../avatar/sections'
import { MANNEQUIN_FINISHES, type FinishLook, type MannequinFinish } from './mannequinFinish'
import { SEAM_PROGRAM_KEY, patchMannequinSeams } from './mannequinShader'
import { STAND_BASE_THICKNESS_CM, standLayout } from './mannequinStand'
import { MannequinStand } from './StandMesh'
import { Cyclorama, StandStudio } from './StudioMeshes'
import type { ColorMode } from './garment'
import { buildOutfit, type SceneGarment } from './layers'
import { bodyMeshes, outfitSceneData } from './scene'
import { CM_TO_M } from './studio'
import { loadLocationAssets, type LocationAssets } from './locationAssets'
import { LocationBackdrop, LocationEnvironment, LocationSun } from './LocationMeshes'
import { LOCATIONS, locationQueryKey, type FittingLocation, type PanoramaLook } from './locations'

/** Цвет за пределами циклорамы — как верх её стены. */
const BACKGROUND_HEX = '#f4f1ec'
/** Циклорама чуть ниже плоскости теней, чтобы они не мерцали на ней (см). */
const BACKDROP_DROP_CM = 0.1
/** Высота точки обзора (доля роста) и расстояние камеры (м). */
const CAMERA_TARGET_SHARE = 0.5
const CAMERA_DISTANCE_M = 2.75
/** Плоскость, принимающая тень манекена (радиус, м), и плотность тени в студии. */
const SHADOW_FLOOR_RADIUS_M = 1.5
const STUDIO_SHADOW_OPACITY = 0.18

export interface FittingSceneProps {
  measurements: Measurements
  /** Вещи снизу вверх по слоям: низ или платье, верх, верхняя одежда. */
  garments: SceneGarment[]
  colorMode: ColorMode
  /** Отделка манекена: белый, телесный или графит. */
  finish: MannequinFinish
  /** Где стоит манекен: студия, улица, лофт или парк. */
  location: FittingLocation
}

/** Белые вершины тела: цвет отделки задаёт материал, вершины несут только затенение. */
const BODY_VERTEX_COLOR = [1, 1, 1] as const

/**
 * Манекен из окрашенного стеклопластика, как в витрине: основа с тонким лаковым слоем и
 * мягким широким бликом, поэтому форма тела читается и в рассеянном свете; по шее, плечам
 * и запястьям идут тонкие канавки разъёмных стыков.
 */
function BodyMesh({ data, look }: { data: MeshData; look: FinishLook }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        // Новый материал при смене отделки: затемнение стыка задаётся при сборке шейдера.
        key={look.hex}
        onBeforeCompile={(shader) => patchMannequinSeams(shader, look.seamDarken)}
        customProgramCacheKey={() => SEAM_PROGRAM_KEY}
        vertexColors
        color={look.hex}
        roughness={look.roughness}
        metalness={0}
        clearcoat={look.clearcoat}
        clearcoatRoughness={look.clearcoatRoughness}
        envMapIntensity={look.envMapIntensity}
      />
    </mesh>
  )
}

/** Вращение камеры вокруг манекена; сдвиг отключён, приближение ограничено. */
function CameraControls({ targetY }: { targetY: number }) {
  const camera = useThree((state) => state.camera)
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, targetY, 0)
    controls.enablePan = false
    controls.minDistance = 0.6
    controls.maxDistance = 4
    controls.maxPolarAngle = Math.PI * 0.55
    controls.update()
    return () => controls.dispose()
  }, [camera, canvas, targetY])
  return null
}

/** Сила отражённого света «студии»: мягкие блики и тени в складках, как на фото. */
const ENVIRONMENT_INTENSITY = 0.35
/**
 * Размытие окружения: панели света «комнаты» не отражаются в ткани прямоугольными
 * бликами в клетку, остаётся только мягкий рассеянный свет.
 */
const ENVIRONMENT_BLUR = 0.4

/**
 * Окружение-«комната» из three.js (генерируется кодом, без внешних файлов): даёт
 * рассеянный отражённый свет со всех сторон, поэтому ткань и манекен выглядят объёмно.
 */
function StudioEnvironment() {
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
 * Мягкий студийный свет: сильнее рассеянный свет комнаты, основной свет слабее и с
 * размытой тенью, поэтому на ткани нет резких теней от рук, а складки видны.
 */
function StudioLights({ height }: { height: number }) {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#d8cfc4', 0.45]} />
      <directionalLight
        position={[1.5, height + 1.5, 2]}
        intensity={1.25}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-1.2}
        shadow-camera-right={1.2}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-0.2}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={10}
      />
      <directionalLight position={[-2, height, 1]} intensity={0.6} />
      <directionalLight position={[0, height + 0.5, -2.5]} intensity={0.7} />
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

/** Модель тела и его сетки: подогнанный скан, если модель загружена, иначе процедурный манекен. */
function sceneBody(
  measurements: Measurements,
  model: HumanModel | undefined,
): { body: BodyModel; bodyData: MeshData[] } {
  if (!model) {
    const body = buildBodyModel(measurements)
    return { body, bodyData: bodyMeshes(body) }
  }
  const fitted = fitHuman(model, measurements)
  return {
    body: humanBodyModel(model, fitted),
    bodyData: [humanMeshData(model, fitted.positions, BODY_VERTEX_COLOR)],
  }
}

/**
 * Сцена: свет, пол с мягкой тенью, стойка, манекен на ней, вещи и вращение камеры пальцем
 * или мышью. Тело и вещи подняты на толщину основания стойки.
 */
export default function FittingScene(props: FittingSceneProps) {
  const { measurements, garments, colorMode, finish, location } = props
  const place = useLocationPlace(location)
  const human = useQuery({
    queryKey: ['human-model'],
    queryFn: () => loadHumanModel(),
    staleTime: Infinity,
  })
  const { body, bodyData: bareBody } = useMemo(
    () => sceneBody(measurements, human.data),
    [measurements, human.data],
  )
  // Тень под подолом, манжетами и низом штанин ложится на тело и нижние слои.
  const { bodyData, garments: garmentData } = useMemo(
    () =>
      shadeOutfitUnderHems(
        bareBody,
        outfitSceneData(
          body,
          buildOutfit(body, garments, colorMode).map((parts, index) => {
            const garment = garments[index] as SceneGarment
            return { parts, category: garment.category, title: garment.title }
          }),
        ),
      ),
    [body, bareBody, garments, colorMode],
  )
  const stand = useMemo(() => standLayout(bareBody, body.heightCm), [bareBody, body.heightCm])
  const casters = useMemo(
    () => [...bodyData, ...garmentData.flatMap((data) => data.meshes)],
    [bodyData, garmentData],
  )
  const look = MANNEQUIN_FINISHES[finish]
  const heightM = body.heightCm * CM_TO_M
  // Точка обзора чуть ниже середины роста: в кадр входит и основание стойки.
  const centerY = heightM * CAMERA_TARGET_SHARE
  return (
    <Canvas
      shadows="soft"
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[SHADOW_FLOOR_RADIUS_M, 64]} />
        <shadowMaterial opacity={place?.look.shadowOpacity ?? STUDIO_SHADOW_OPACITY} />
      </mesh>
      <group scale={CM_TO_M}>
        <MannequinStand layout={stand} />
        <StandStudio stand={stand} casters={casters} />
      </group>
      <group scale={CM_TO_M} position={[0, STAND_BASE_THICKNESS_CM * CM_TO_M, 0]}>
        {bodyData.map((data, index) => (
          <BodyMesh key={`body-${index}`} data={data} look={look} />
        ))}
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
