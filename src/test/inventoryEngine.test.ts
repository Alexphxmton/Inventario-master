import { describe, expect, it } from 'vitest'
import { calculateWeightedAverageCost, evaluateSaleStockDemand } from '@/lib/inventoryEngine'
import type { MenuItem, Product } from '@/types/database'

function makeProduct(partial: Partial<Product> & Pick<Product, 'id' | 'name' | 'unit' | 'base_unit' | 'unit_conversion_factor'>): Product {
  return {
    branch_id: '00000000-0000-0000-0000-000000000001',
    sku: partial.id.toUpperCase(),
    description: null,
    category_id: 'cat-1',
    unit_cost: 10,
    sale_price: null,
    min_stock: 1,
    min_stock_base: 1 * partial.unit_conversion_factor,
    current_stock_base: 0,
    is_direct_sale: false,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...partial,
  }
}

describe('Motor de inventario, costo promedio y consumo de recetas', () => {
  it('calcula correctamente el costo promedio ponderado con conversión de unidades (kg y g)', () => {
    // Stock actual: 2 kg (2000 g) a Bs 10/kg. Compra: 500 g a Bs 0.016/g (equiv. Bs 16/kg)
    // Valor anterior: 2 * 10 = Bs 20. Valor compra: 500 * 0.016 = Bs 8. Total: Bs 28 / 2.5 kg = Bs 11.20/kg
    const result = calculateWeightedAverageCost({
      currentStockBase: 2000,
      currentUnitCost: 10,
      productUnit: 'kg',
      purchasedQty: 500,
      purchasedUnit: 'g',
      purchasedUnitCost: 0.016,
    })

    expect(result.newStockBase).toBe(2500)
    expect(result.newUnitCost).toBeCloseTo(11.2, 4)
  })

  it('descuenta los ingredientes exactos al vender 3 hamburguesas simples', () => {
    const pan = makeProduct({ id: 'pan', name: 'Pan', unit: 'unidad', base_unit: 'unidad', unit_conversion_factor: 1, current_stock_base: 10 })
    const carne = makeProduct({ id: 'carne', name: 'Carne', unit: 'unidad', base_unit: 'unidad', unit_conversion_factor: 1, current_stock_base: 10 })
    const queso = makeProduct({ id: 'queso', name: 'Queso', unit: 'unidad', base_unit: 'unidad', unit_conversion_factor: 1, current_stock_base: 10 })
    const tomate = makeProduct({ id: 'tomate', name: 'Tomate', unit: 'kg', base_unit: 'g', unit_conversion_factor: 1000, current_stock_base: 1000 })
    const lechuga = makeProduct({ id: 'lechuga', name: 'Lechuga', unit: 'kg', base_unit: 'g', unit_conversion_factor: 1000, current_stock_base: 1000 })

    const productsMap = new Map<string, Product>([
      [pan.id, pan],
      [carne.id, carne],
      [queso.id, queso],
      [tomate.id, tomate],
      [lechuga.id, lechuga],
    ])

    const hamburguesa: MenuItem = {
      id: 'menu-1',
      branch_id: '00000000-0000-0000-0000-000000000001',
      sku: 'MNU-HAM-01',
      name: 'Hamburguesa simple',
      description: null,
      category_name: 'Hamburguesas',
      sale_price: 18,
      item_type: 'prepared',
      direct_product_id: null,
      direct_quantity: null,
      direct_unit: null,
      is_active: true,
      created_at: '',
      updated_at: '',
      recipes: [
        {
          id: 'rec-1',
          branch_id: '00000000-0000-0000-0000-000000000001',
          menu_item_id: 'menu-1',
          version: 1,
          name: 'Estándar',
          notes: null,
          is_active: true,
          created_by: null,
          created_at: '',
          updated_at: '',
          items: [
            { id: '1', recipe_id: 'rec-1', product_id: 'pan', quantity: 1, unit: 'unidad', quantity_base: 1 },
            { id: '2', recipe_id: 'rec-1', product_id: 'carne', quantity: 1, unit: 'unidad', quantity_base: 1 },
            { id: '3', recipe_id: 'rec-1', product_id: 'queso', quantity: 1, unit: 'unidad', quantity_base: 1 },
            { id: '4', recipe_id: 'rec-1', product_id: 'tomate', quantity: 30, unit: 'g', quantity_base: 30 },
            { id: '5', recipe_id: 'rec-1', product_id: 'lechuga', quantity: 20, unit: 'g', quantity_base: 20 },
          ],
        },
      ],
    }

    const res = evaluateSaleStockDemand([{ menuItem: hamburguesa, quantity: 3 }], productsMap)
    expect(res.canCompleteSale).toBe(true)
    expect(res.missing).toEqual([])
    expect(res.requirements.find((r) => r.productId === 'pan')?.requiredBase).toBe(3)
    expect(res.requirements.find((r) => r.productId === 'tomate')?.requiredBase).toBe(90)
    expect(res.requirements.find((r) => r.productId === 'lechuga')?.requiredBase).toBe(60)
  })

  it('bloquea la venta e informa qué ingredientes faltan cuando hay stock insuficiente', () => {
    const pan = makeProduct({ id: 'pan', name: 'Pan', unit: 'unidad', base_unit: 'unidad', unit_conversion_factor: 1, current_stock_base: 2 })
    const gaseosa = makeProduct({ id: 'gas', name: 'Gaseosa 500ml', unit: 'unidad', base_unit: 'unidad', unit_conversion_factor: 1, current_stock_base: 1, is_direct_sale: true })

    const productsMap = new Map<string, Product>([
      [pan.id, pan],
      [gaseosa.id, gaseosa],
    ])

    const hamburguesa: MenuItem = {
      id: 'menu-1',
      branch_id: '00000000-0000-0000-0000-000000000001',
      sku: 'MNU-HAM-01',
      name: 'Hamburguesa simple',
      description: null,
      category_name: 'Hamburguesas',
      sale_price: 18,
      item_type: 'prepared',
      direct_product_id: null,
      direct_quantity: null,
      direct_unit: null,
      is_active: true,
      created_at: '',
      updated_at: '',
      recipes: [
        {
          id: 'rec-1',
          branch_id: '00000000-0000-0000-0000-000000000001',
          menu_item_id: 'menu-1',
          version: 1,
          name: 'Estándar',
          notes: null,
          is_active: true,
          created_by: null,
          created_at: '',
          updated_at: '',
          items: [{ id: '1', recipe_id: 'rec-1', product_id: 'pan', quantity: 1, unit: 'unidad', quantity_base: 1 }],
        },
      ],
    }

    const sodaMenu: MenuItem = {
      id: 'menu-2',
      branch_id: '00000000-0000-0000-0000-000000000001',
      sku: 'MNU-BEB-01',
      name: 'Gaseosa 500ml',
      description: null,
      category_name: 'Bebidas',
      sale_price: 7,
      item_type: 'direct_sale',
      direct_product_id: 'gas',
      direct_quantity: 1,
      direct_unit: 'unidad',
      is_active: true,
      created_at: '',
      updated_at: '',
    }

    const res = evaluateSaleStockDemand(
      [
        { menuItem: hamburguesa, quantity: 3 },
        { menuItem: sodaMenu, quantity: 2 },
      ],
      productsMap,
    )

    expect(res.canCompleteSale).toBe(false)
    expect(res.missing).toHaveLength(2)
    expect(res.missing[0]).toContain('Pan')
    expect(res.missing[1]).toContain('Gaseosa 500ml')
  })
})
