import { convertToBaseUnit, getUnitMeta } from '@/lib/formatters'
import type { MenuItem, Product, UnitType } from '@/types/database'

export interface WeightedAverageCostInput {
  currentStockBase: number
  currentUnitCost: number
  productUnit: UnitType
  purchasedQty: number
  purchasedUnit: UnitType
  purchasedUnitCost: number
}

export function calculateWeightedAverageCost(input: WeightedAverageCostInput): {
  newStockBase: number
  newUnitCost: number
} {
  const prodMeta = getUnitMeta(input.productUnit)
  const purMeta = getUnitMeta(input.purchasedUnit)
  const qtyBase = convertToBaseUnit(input.purchasedQty, input.purchasedUnit, prodMeta.baseUnit)

  const oldCostPerBase = input.currentUnitCost / prodMeta.factor
  const newCostPerBase = input.purchasedUnitCost / purMeta.factor
  const newStockBase = Number((input.currentStockBase + qtyBase).toFixed(4))

  if (newStockBase <= 0) {
    return { newStockBase: 0, newUnitCost: input.purchasedUnitCost }
  }

  const newAvgCostPerBase =
    (input.currentStockBase * oldCostPerBase + qtyBase * newCostPerBase) / newStockBase
  const newUnitCost = Number((newAvgCostPerBase * prodMeta.factor).toFixed(4))

  return { newStockBase, newUnitCost }
}

export interface SaleDemandLine {
  menuItem: MenuItem
  quantity: number
}

export interface IngredientDemandResult {
  requirements: { productId: string; productName: string; requiredBase: number; availableBase: number; sufficient: boolean }[]
  missing: string[]
  canCompleteSale: boolean
}

export function evaluateSaleStockDemand(
  lines: SaleDemandLine[],
  productsMap: Map<string, Product>,
): IngredientDemandResult {
  const demandMap = new Map<string, number>()

  for (const line of lines) {
    if (line.quantity <= 0) continue

    if (line.menuItem.item_type === 'direct_sale') {
      if (!line.menuItem.direct_product_id || !line.menuItem.direct_quantity || !line.menuItem.direct_unit) {
        throw new Error(`El producto de venta directa "${line.menuItem.name}" no está vinculado a inventario.`)
      }
      const prod = productsMap.get(line.menuItem.direct_product_id)
      if (!prod) throw new Error(`Producto de inventario no encontrado para "${line.menuItem.name}".`)
      const reqBase = convertToBaseUnit(
        line.menuItem.direct_quantity * line.quantity,
        line.menuItem.direct_unit,
        prod.base_unit,
      )
      demandMap.set(prod.id, (demandMap.get(prod.id) ?? 0) + reqBase)
    } else {
      const activeRecipe = line.menuItem.recipes?.find((r) => r.is_active)
      if (!activeRecipe) {
        throw new Error(`El plato "${line.menuItem.name}" no tiene una receta activa configurada.`)
      }
      for (const ri of activeRecipe.items ?? []) {
        const reqBase = Number((ri.quantity_base * line.quantity).toFixed(4))
        demandMap.set(ri.product_id, (demandMap.get(ri.product_id) ?? 0) + reqBase)
      }
    }
  }

  const requirements = Array.from(demandMap.entries()).map(([productId, requiredBase]) => {
    const prod = productsMap.get(productId)
    const availableBase = prod?.current_stock_base ?? 0
    return {
      productId,
      productName: prod?.name ?? 'Ingrediente',
      requiredBase,
      availableBase,
      sufficient: Boolean(prod?.is_active) && availableBase >= requiredBase,
    }
  })

  const missing = requirements
    .filter((r) => !r.sufficient)
    .map((r) => `${r.productName} (disp: ${r.availableBase}, req: ${r.requiredBase})`)

  return {
    requirements,
    missing,
    canCompleteSale: missing.length === 0,
  }
}
