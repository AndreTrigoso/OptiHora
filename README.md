# OptiHora — Optimizador Matemático de Horarios Universitarios

**OptiHora** es un optimizador exacto de horarios universitarios impulsado por un motor de alto rendimiento en **C++17 compilado a WebAssembly (Emscripten)** y una interfaz moderna en **React + Vite + TypeScript + Tailwind CSS**, diseñado para ejecutarse **100% en el navegador sin backend** y desplegarse gratis en Vercel.

---

## Arquitectura del Motor Matemático (`/engine`)

### 1. Representación con Bitmasks de 30 bits (`O(1)`)
La semana académica se modela en **6 días** (Lunes = `0` .. Sábado = `5`) desde las **07:00 hasta las 22:00** en bloques discretos de **30 minutos** (`30` slots por día). Cada día cabe exactamente en un entero sin signo `uint32_t`, por lo que cualquier horario completo ocupa solo **24 bytes** (`std::array<uint32_t, 6>`):

- **Detección de cruces en `O(1)`:** verificar si una sección choca con el horario acumulado o con las franjas bloqueadas (`blocked_mask`) se reduce a 6 operaciones `AND` a nivel de bits:
  ```cpp
  ((a[0] & b[0]) | (a[1] & b[1]) | (a[2] & b[2]) |
   (a[3] & b[3]) | (a[4] & b[4]) | (a[5] & b[5])) != 0u
  ```
- **Cálculo de horas muertas (huecos) con instrucciones de CPU:** utilizando `__builtin_ctz`, `__builtin_clz` y `__builtin_popcount` (con fallback portable C++17), los huecos de cada día se obtienen directamente como `(last_bit - first_bit + 1) - popcount(day_mask)`.
- **Franjas tempranas y nocturnas:**
  - `EARLY_MASK = 0x0000000Fu` (bits `0..3`, antes de las `09:00 AM`).
  - `LATE_MASK  = 0x3F000000u` (bits `24..29`, desde las `07:00 PM` hasta `10:00 PM`).

### 2. Algoritmo Branch & Bound con Heurística MRV
1. **Filtrado inicial:** descarta en `O(1)` toda sección que choque contra `blocked_mask`.
2. **Ordenamiento *Minimum Remaining Values* (MRV):** ordena los cursos activos de menor a mayor cantidad de secciones compatibles para detectar y podar ramas infactibles en los primeros niveles del árbol.
3. **Poda por cota superior admisible (*Branch & Bound*):** precalcula cotas de sufijo (`suffix_max_rating`, `suffix_min_early`, `suffix_min_late`) y usa la monotonicidad de los días libres para calcular una cota superior exacta de cualquier completación parcial. Si una rama no puede superar el 3.er mejor puntaje actual, se poda inmediatamente.
4. **Top 3 soluciones óptimas distintas:** devuelve las 3 mejores combinaciones únicas junto con métricas reales del motor (`combinations_evaluated`, `branches_pruned`, `execution_time_ms`).

### 3. Función Objetivo Ponderada (Pesos `0–10`)
```text
score = 100
      + weight_free_days * (free_days * 15.0)
      + weight_professor * (avg_professor_rating * 12.0)
      - weight_min_gaps  * (total_gap_hours * 5.0)
      - weight_no_early  * (early_hours * 4.0)
      - weight_no_late   * (late_hours * 4.0)
```

### 4. Puente WebAssembly con Fallback Automático (`wasmBridge.ts`)
El frontend intenta cargar asíncronamente `/wasm/optihora_engine.js` y `/wasm/optihora_engine.wasm`.
- Si los binarios están presentes, ejecuta el motor nativo en **C++17 WebAssembly** (`⚡ Motor C++ (WebAssembly)`).
- Si aún no han sido compilados con Emscripten, activa automáticamente el **TS Fallback** equivalente con exactamente la misma interfaz JSON y el mismo algoritmo Bitmasks + MRV + Branch & Bound.

---

## Estructura del Proyecto

```text
OptiHora/
├── engine/
│   ├── solver.hpp          # Tipos, constantes bitmask (30 bits/día) y firmas
│   ├── solver.cpp          # Motor Branch & Bound + MRV + parser/serializador JSON ligero
│   ├── bindings.cpp        # Bindings embind (solve_schedule_json)
│   ├── test_solver.cpp     # Suite de pruebas unitarias C++17
│   └── build_wasm.bat      # Script de compilación Emscripten -> frontend/public/wasm/
├── frontend/
│   ├── public/wasm/        # Destino de optihora_engine.js y optihora_engine.wasm
│   ├── src/
│   │   ├── components/     # TopBar, ConfigPanel, CourseModal, WeeklyGrid
│   │   ├── data/           # Ciclo Demo realista (6 cursos, 24 secciones)
│   │   ├── engine/         # wasmBridge.ts (WASM + TS Fallback)
│   │   ├── types/          # Contratos TypeScript
│   │   └── utils/          # Operaciones bitmask y exportador Google Calendar (.ics RFC 5545)
│   ├── vercel.json         # Cabeceras application/wasm y rewrite SPA
│   └── package.json
└── README.md
```

---

## Cómo Compilar y Ejecutar

### 1. Pruebas Unitarias del Motor C++17 (Nativo)
```powershell
cd engine
g++ -std=c++17 -O3 -Wall -Wextra solver.cpp test_solver.cpp -o test_solver.exe
.\test_solver.exe
```

### 2. Compilar el Motor C++17 a WebAssembly (Emscripten)
Si aún no tienes Emscripten instalado:
```powershell
git clone https://github.com/emscripten-core/emsdk.git C:\emsdk
cd C:\emsdk
.\emsdk install latest
.\emsdk activate latest
.\emsdk_env.bat
```

Luego compila OptiHora a `.wasm`:
```powershell
cd C:\ruta\a\OptiHora\engine
.\build_wasm.bat
```

Comando equivalente directo:
```powershell
em++ -std=c++17 -O3 solver.cpp bindings.cpp --bind `
  -s MODULARIZE=1 `
  -s EXPORT_ES6=1 `
  -s EXPORT_NAME="createOptiHoraModule" `
  -s ENVIRONMENT="web,worker" `
  -s ALLOW_MEMORY_GROWTH=1 `
  -o ..\frontend\public\wasm\optihora_engine.js
```

En cuanto `optihora_engine.js` y `optihora_engine.wasm` estén en `frontend/public/wasm/`, la aplicación cambiará automáticamente el badge a **`⚡ Motor C++ (WebAssembly)`**.

### 3. Desarrollo Local del Frontend
```powershell
cd frontend
npm install
npm run dev
```

### 4. Despliegue 100% Gratis en Vercel
1. Sube este repositorio a GitHub.
2. Importa el proyecto en [Vercel](https://vercel.com) y establece **Root Directory** en `frontend`.
3. Framework Preset: **Vite** · Build Command: `npm run build` · Output Directory: `dist`.
4. `frontend/vercel.json` ya incluye el encabezado `Content-Type: application/wasm` y el rewrite SPA.
