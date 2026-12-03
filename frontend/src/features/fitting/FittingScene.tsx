// 3D-сцена примерочной: анатомическое тело по меркам (MakeHuman, CC0) на витринной стойке
// и вещи слоями. Пока файл модели грузится или если он недоступен — процедурный манекен.
// Загружается лениво (React.lazy), чтобы three.js не утяжелял остальные страницы.
import { Canvas, useThree } from '@react-three/fiber'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  PMREMGenerator,
  Vector2,
  type Texture,
} from 'three'
import { shadeOutfitUnderHems } from './hemShadow'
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
import { srgbToLinear } from './colors'
import { FABRIC_LOOK, fabricFor, roughnessFactor, type FabricKind } from './fabric'
import { useFabricBump, useFabricMaps, type FabricMaps } from './fabricMaps'
import { REVERSE_LOOK } from './inside'
import { MANNEQUIN_FINISHES, type FinishLook, type MannequinFinish } from './mannequinFinish'
import { SEAM_PROGRAM_KEY, patchMannequinSeams } from './mannequinShader'
import { STAND_BASE_THICKNESS_CM, standLayout } from './mannequinStand'
import { MannequinStand } from './StandMesh'
import { Cyclorama, StandStudio } from './StudioMeshes'
import { REVERSE_PROGRAM_KEY, patchReverseSide } from './reverseShader'
import type { ColorMode } from './garment'
import { buildOutfit, type SceneGarment } from './layers'
import { bodyMeshes, outfitSceneData, type GarmentSceneData } from './scene'

/** Сантиметры модели → метры сцены. */
const CM_TO_M = 0.01
/** Цвет за пределами циклорамы — как верх её стены. */
const BACKGROUND_HEX = '#f4f1ec'
/** Циклорама чуть ниже плоскости теней, чтобы они не мерцали на ней (см). */
const BACKDROP_DROP_CM = 0.1
/** Высота точки обзора (доля роста) и расстояние камеры (м). */
const CAMERA_TARGET_SHARE = 0.5
const CAMERA_DISTANCE_M = 2.75

export interface FittingSceneProps {
  measurements: Measurements
  /** Вещи снизу вверх по слоям: низ или платье, верх, верхняя одежда. */
  garments: SceneGarment[]
  colorMode: ColorMode
  /** Отделка манекена: белый, телесный или графит. */
  finish: MannequinFinish
}

/** Белые вершины тела: цвет отделки задаёт материал, вершины несут только затенение. */
const BODY_VERTEX_COLOR = [1, 1, 1] as const

/** Геометрия из готовых массивов; освобождается при смене данных. */
function useGeometry(data: MeshData): BufferGeometry {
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

/** Свойства ткани, общие для деталей одной вещи: карты-сканы или процедурный рельеф. */
interface FabricSurface {
  kind: FabricKind
  maps: FabricMaps | null
  bump: Texture
}

/**
 * Ткань: отблеск ворса (sheen), у кожи — лаковый слой. Рельеф и матовость берутся из
 * карт-сканов; пока их нет — процедурный рельеф и ровная шероховатость. Обратная сторона
 * рисуется изнанкой этой ткани, внутри вещи свет приглушён (см. reverseShader.ts).
 */
function GarmentMesh({ data, surface }: { data: MeshData; surface: FabricSurface }) {
  const geometry = useGeometry(data)
  const look = FABRIC_LOOK[surface.kind]
  const { maps } = surface
  const normalScale = useMemo(
    () => new Vector2(look.normalStrength, look.normalStrength),
    [look.normalStrength],
  )
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        // Новый материал при смене ткани или набора карт: шейдеру нужно пересобраться.
        key={`${surface.kind}-${maps ? 'scanned' : 'procedural'}`}
        onBeforeCompile={(shader) => patchReverseSide(shader, REVERSE_LOOK[surface.kind])}
        customProgramCacheKey={() => REVERSE_PROGRAM_KEY}
        vertexColors
        side={DoubleSide}
        roughness={maps ? roughnessFactor(look) : look.roughness}
        roughnessMap={maps?.rough ?? null}
        normalMap={maps?.normal ?? null}
        normalScale={normalScale}
        bumpMap={maps ? null : surface.bump}
        bumpScale={look.bumpScale}
        sheen={look.sheen}
        sheenRoughness={look.sheenRoughness}
        sheenColor="#ffffff"
        clearcoat={look.clearcoat}
        clearcoatRoughness={look.clearcoatRoughness}
      />
    </mesh>
  )
}

/** Швы и строчка: матовые нитки, чуть «впереди» ткани по глубине, чтобы не мерцать. */
function TrimMesh({ data }: { data: MeshData }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        vertexColors
        side={DoubleSide}
        roughness={0.85}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  )
}

/** Все детали одной вещи с тканью по её названию или категории, плюс швы и строчка. */
function GarmentGroup({ data, garment }: { data: GarmentSceneData; garment: SceneGarment }) {
  const kind = fabricFor(garment.category, garment.title)
  const maps = useFabricMaps(kind)
  const bump = useFabricBump(kind)
  const surface = useMemo(() => ({ kind, maps, bump }), [kind, maps, bump])
  return (
    <>
      {[...data.meshes, ...data.collars, ...data.facings].map((mesh, index) => (
        <GarmentMesh key={index} data={mesh} surface={surface} />
      ))}
      {data.trims.indices.length > 0 && <TrimMesh data={data.trims} />}
    </>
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
  const { measurements, garments, colorMode, finish } = props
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
      <StudioEnvironment />
      <StudioLights height={heightM} />
      <group scale={CM_TO_M} position={[0, -BACKDROP_DROP_CM * CM_TO_M, 0]}>
        <Cyclorama />
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.5, 64]} />
        <shadowMaterial opacity={0.18} />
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
          />
        ))}
      </group>
      <CameraControls targetY={centerY} />
    </Canvas>
  )
}
