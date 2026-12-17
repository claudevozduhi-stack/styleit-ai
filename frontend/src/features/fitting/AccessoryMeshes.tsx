// Аксессуары в сцене примерочной: материал вещи (кожа, ткань, трикотаж) и металл фурнитуры.
// Сетки строит accessories/accessories.ts.
import { DoubleSide } from 'three'
import type { MeshData } from '../avatar/loft'
import type { AccessoryMeshData } from './accessories/accessories'
import { useGeometry } from './useGeometry'

/** Деталь из материала аксессуара; двусторонняя — у козырька и концов платка видна изнанка. */
function AccessoryPart({ data, roughness }: { data: MeshData; roughness: number }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        vertexColors
        roughness={roughness}
        metalness={0}
        clearcoat={roughness < 0.5 ? 0.2 : 0}
        clearcoatRoughness={0.45}
        side={DoubleSide}
      />
    </mesh>
  )
}

/** Металлическая фурнитура: пряжка, цепочка. */
function HardwarePart({ data }: { data: MeshData }) {
  const geometry = useGeometry(data)
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial vertexColors roughness={0.28} metalness={0.9} />
    </mesh>
  )
}

/** Все аксессуары образа. */
export function Accessories({ items }: { items: AccessoryMeshData[] }) {
  return (
    <>
      {items.map((item, index) => (
        <group key={index}>
          {item.meshes.map((data, part) => (
            <AccessoryPart key={`m-${part}`} data={data} roughness={item.roughness} />
          ))}
          {item.hardware.map((data, part) => (
            <HardwarePart key={`h-${part}`} data={data} />
          ))}
        </group>
      ))}
    </>
  )
}
