// Обувь манекена в сцене примерочной: верх и подошва по стопам тела (см. shoeMesh.ts),
// вид и цвет пары — по вещам образа (см. footwear.ts).
import type { MeshData } from '../avatar/loft'
import type { SceneShoes } from './sceneShoes'
import { useGeometry } from './useGeometry'

/** Одна деталь обуви: цвет в вершинах, блеск — по материалу детали. */
function ShoePart({ data, roughness }: { data: MeshData; roughness: number }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        vertexColors
        roughness={roughness}
        metalness={0}
        clearcoat={roughness < 0.5 ? 0.15 : 0}
        clearcoatRoughness={0.5}
      />
    </mesh>
  )
}

/** Пара обуви: кожаный или текстильный верх и матовая резиновая подошва. */
export function Shoes({ shoes }: { shoes: SceneShoes }) {
  return (
    <>
      {shoes.shoes.map((shoe, index) => (
        <group key={index}>
          {shoe.upper.map((data, part) => (
            <ShoePart key={part} data={data} roughness={shoes.spec.upperRoughness} />
          ))}
          <ShoePart data={shoe.sole} roughness={0.85} />
        </group>
      ))}
    </>
  )
}
