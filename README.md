<<<<<<< HEAD
# Inventario Master — Sistema de Gestión de Inventario para Comida Rápida

Aplicación web SaaS profesional y transaccional diseñada para administrar integralmente el inventario, compras, recetas, ventas, mermas, kardex y reportes de un establecimiento de comida rápida.

---

## Tecnologías Utilizadas

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide React, React Router, TanStack Query, React Hook Form, Zod, Recharts, date-fns / date-fns-tz, Sonner.
- **Exportación de reportes:** SheetJS (`xlsx`) para Excel y `jsPDF` + `jspdf-autotable` para PDF.
- **Backend y Base de Datos:** Supabase (PostgreSQL, Supabase Auth, Row Level Security y funciones RPC transaccionales en PL/pgSQL).
- **Configuración regional:** Moneda `Bs` (Bolivianos), formato `DD/MM/YYYY`, zona horaria `America/La_Paz`, unidades `unidad`, `kg`, `g`, `l`, `ml` y `paquete`.

---

## Módulos Implementados

1. **Dashboard Principal:** 8 indicadores reales desde PostgreSQL, 4 gráficos estadísticos (compras vs ventas mensuales, evolución de movimientos, platos más vendidos, ingredientes con mayor consumo) y tabla de actividad reciente.
2. **Inventario:** Existencias en tiempo real en unidades configuradas, alertas de stock bajo/agotado y valorización al costo promedio.
3. **Productos e Ingredientes:** Catálogo maestro con SKU, unidad base, costo unitario, stock mínimo, búsqueda, filtros, historial por producto y bloqueo de eliminación física cuando existen movimientos históricos.
4. **Categorías:** Administración de categorías con color identificador y activación/desactivación.
5. **Compras e Ingresos:** Registro multi-ítem atómico mediante RPC (`rpc_register_purchase`), actualización de stock en unidad base, recálculo de costo promedio ponderado, control de idempotencia y anulación con movimientos compensatorios (`rpc_cancel_purchase`).
6. **Proveedores:** Registro completo e historial de compras por proveedor.
7. **Menú y Recetas:** Diferenciación entre platos preparados con receta y productos de venta directa; editor de recetas con cálculo de costo estimado, validación de compatibilidad de unidades y versionamiento histórico (`rpc_save_recipe`).
8. **Ventas:** Interfaz rápida de punto de venta con vista previa de ingredientes a descontar, bloqueo ante stock insuficiente detallando ingredientes faltantes, operación atómica (`rpc_register_sale`) y anulación con restitución exacta (`rpc_cancel_sale`).
9. **Movimientos de Inventario (Kardex):** Historial inmutable protegido por trigger SQL, con filtros por producto, categoría, tipo, usuario y fechas, más exportación a Excel.
10. **Ajustes, Mermas y Desperdicios:** Registro diferenciado de mermas/desperdicios, ajustes positivos/negativos por conteo físico y devoluciones (`rpc_register_adjustment`).
11. **Reportes:** Inventario actual, compras, ventas e ingresos, consumo y mermas con filtros por fecha y exportación a Excel y PDF (diferenciando ingresos brutos por ventas de utilidad neta).
12. **Usuarios y Permisos:** Roles `Administrador`, `Encargado de inventario` y `Empleado`, aplicados tanto en la interfaz como en PostgreSQL mediante RLS y RPCs, más bitácora de auditoría.
13. **Configuración:** Datos comerciales del establecimiento, alertas de stock bajo y parámetros regionales.

---

## Instalación y Configuración Local

### 1. Requisitos previos
- Node.js 20+ y npm 10+
- Una cuenta y proyecto en [Supabase](https://supabase.com)

### 2. Clonar e instalar dependencias

```bash
npm install
```

### 3. Configurar variables de entorno

Copia `.env.example` a `.env`:

```bash
cp .env.example .env
```

Completa con tus credenciales públicas de Supabase (**nunca** incluyas `SUPABASE_SERVICE_ROLE_KEY` en el frontend):

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_clave_anon_publica
VITE_APP_NAME=Inventario Master
VITE_DEFAULT_TIMEZONE=America/La_Paz
VITE_DEFAULT_CURRENCY=Bs
```

### 4. Configurar la base de datos en Supabase

Ejecuta los scripts SQL en el **SQL Editor** de tu proyecto Supabase en el siguiente orden exacto:

1. `supabase/migrations/20260101000001_initial_schema.sql`
2. `supabase/migrations/20260101000002_rls_policies.sql`
3. `supabase/migrations/20260101000003_rpc_functions.sql`
4. `supabase/migrations/20260101000004_grants_and_backfill.sql`

### 5. Ejecutar en desarrollo

```bash
npm run dev
```

Al ingresar por primera vez, ve a la pestaña **Crear cuenta**: el **primer usuario registrado** recibirá automáticamente el rol de **Administrador**. Los siguientes usuarios iniciarán como **Empleado** hasta que un Administrador les asigne otro rol en **Usuarios y permisos**.

---

## Datos de Demostración vs. Producción

Los datos de prueba están completamente separados de las migraciones principales:

- **Para cargar datos de ejemplo** (luego de crear tu primer usuario Administrador): ejecuta `supabase/seed_demo.sql` en el SQL Editor de Supabase. Esto cargará categorías, proveedores demo, ingredientes, platos del menú, recetas editables y una compra inicial de prueba.
- **Para pasar a producción con datos reales:** ejecuta `supabase/reset_to_production.sql` en el SQL Editor para limpiar los datos de prueba manteniendo intactos tus usuarios y roles.

---

## Arquitectura de Base de Datos (Tablas y Relaciones)

| Tabla | Propósito principal |
| :--- | :--- |
| `branches` | Sucursales del negocio (preparado para multi-sucursal; arranca con `Sucursal Principal`). |
| `business_settings` | Datos comerciales, moneda (`Bs`), zona horaria (`America/La_Paz`) y alertas. |
| `roles` | Definición de roles: `admin`, `inventory_manager`, `employee`. |
| `profiles` | Perfiles vinculados a `auth.users(id)`, rol y sucursal asignada. |
| `categories` | Categorías de ingredientes y productos. |
| `products` | Ingredientes e insumos con unidad de visualización, `base_unit`, `current_stock_base` y costo promedio. |
| `suppliers` | Proveedores de mercadería. |
| `purchases` / `purchase_items` | Cabecera y detalle de compras registradas o anuladas (con clave de idempotencia). |
| `menu_items` | Platos preparados y productos de venta directa del menú. |
| `recipes` / `recipe_items` | Recetas versionadas por plato (`is_active` único para la versión activa). |
| `sales` / `sale_items` | Ventas confirmadas o anuladas y su costo estimado de ingredientes. |
| `stock_movements` | Kardex inmutable de cada entrada o salida con saldo anterior, nuevo saldo y referencia. |
| `inventory_adjustments` | Mermas, desperdicios, devoluciones y ajustes por conteo físico. |
| `audit_logs` | Bitácora de auditoría de acciones críticas. |

---

## Decisiones Provisionales del Negocio Documentadas

1. **Primer usuario Administrador:** Para facilitar la puesta en marcha sin requerir scripts con `service_role` desde el cliente, el primer usuario registrado mediante Supabase Auth recibe el rol `admin`. En un entorno con múltiples administradores previos, los nuevos registros quedan como `employee` por seguridad.
2. **Recetas y porciones iniciales:** Las recetas de `seed_demo.sql` (Hamburguesa simple, doble, Salchipapa, Papas fritas) usan cantidades de referencia editables que deben ajustarse al gramaje real de tu cocina antes de operar.
3. **Conversión entre `paquete` y `unidad`:** `paquete` se maneja como unidad independiente para evitar conversiones ambiguas (ej. paquetes de 10 vs 24 unidades). Si compras por paquete y consumes por unidad, registra el producto en `unidad` ingresando el total de unidades recibidas.

---

## Pruebas y Calidad

```bash
# Ejecutar pruebas unitarias y de lógica de inventario
npm test

# Compilar TypeScript y generar bundle de producción
npm run build

# Verificar lint
npm run lint
```

---

## Despliegue en Hosting Comercial (Vercel / Netlify)

El proyecto incluye `vercel.json` configurado para enrutamiento SPA.

1. Sube el repositorio a GitHub/GitLab.
2. Importa el proyecto en Vercel o Netlify (`Build Command: npm run build`, `Output Directory: dist`).
3. Configura las variables de entorno `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en el panel del hosting.
4. En Supabase Dashboard -> **Authentication -> URL Configuration**, agrega el dominio de producción en *Site URL* y *Redirect URLs*.
=======
# Inventario-master
>>>>>>> e3113604fb08d79e23ebb27027f2f376aef1bfce
