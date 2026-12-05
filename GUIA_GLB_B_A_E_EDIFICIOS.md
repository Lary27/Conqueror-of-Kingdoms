# BLOQUES B–E — FICHAS DE DISEÑO DE LOS EDIFICIOS RESTANTES (PENDIENTES)
Reglas generales, receta y herramientas: `GUIA_MODELOS_GLB.md`. Ejemplo ya hecho: `GUIA_GLB_A_CASTILLO.md`.
**Estado:** solo diseño en papel (no hay modelos de estos bloques todavía). Cada ficha es un minibloque que se ejecuta cuando el dueño lo ordene («Ejecuta B1», etc.).
**Pendiente de confirmar en M3D-7.1/7.2:** huella en celdas de cada edificio y máximo de niveles (propuesta de etapas: mismas franjas 1–4, 5–9, 10–14, 15–19, 20–24, 25; ver guía general). Todas las fichas parten de la **plataforma base idéntica** en las 6 etapas.
Formato de cada ficha: **silueta reconocible** → **E1 (inicio)** → **cambio al subir** → **E6 (máximo)**. Colores de la paleta: `piedra`, `madera`, `paja`, `hierro`, `techo_rojo/azul/verde`, `oro`, `tela_*`, `brasa`, `agua`, `cristal`.

## Bloque B — Recursos
| Minibloque | Edificio (`id`) | Silueta reconocible | E1 → E6 |
|---|---|---|---|
| **B1** | Granja (`farm`) | Granero de madera con tejado a dos aguas + campo de surcos | Cobertizo y pocos surcos → granero grande → silo cilíndrico → molino con aspas → segundo granero y carretas de heno → silos y molino dorados |
| **B2** | Aserradero (`sawmill`) | Cabaña abierta con sierra, pilas de troncos y tocón de trabajo | Sierra a mano y 2 troncos → cobertizo con techo → rueda de agua → segunda nave → grúa de troncos y pilas altas → remates de hierro y oro |
| **B3** | Cantera (`quarry`) | Foso escalonado con grúa de madera y bloques de piedra | Pozo pequeño y picos → terraza → grúa → carretilla de bloques → dos grúas, foso profundo → pórtico de piedra y vagoneta dorada |
| **B4** | Casa Moneda (`mint`) | Edificio de piedra con chimenea, yunque y cofre de monedas | Casita con cofre → edificio de piedra con chimenea → ventanas con rejas → pilas de monedas → sala con cúpula → cúpula y emblema dorados |

## Bloque C — Militares
| Minibloque | Edificio (`id`) | Silueta reconocible | E1 → E6 |
|---|---|---|---|
| **C1** | Cuartel de infantería (`barracks_inf`) | Edificio largo con escudos y maniquíes de entrenamiento | Barracón de madera → piedra y tejado → patio con maniquíes → torre de vigía → estandartes y armería → cuartel fortificado con remates dorados |
| **C2** | Establo / caballería (`barracks_cav`) | Establo con corral cercado y abrevadero | Corral y cobertizo → establo cerrado → pesebres y heno → picadero circular → torre con bandera → establo señorial con cúpula |
| **C3** | Campo de artillería (`barracks_art`) | Campo abierto con catapultas y pilas de munición | Una catapulta y empalizada → dos máquinas → almacén de munición → torre de puntería → muro con almenas → fortín de artillería con piezas doradas |
| **C4** | Taller de asedio (`barracks_siege`) | Nave abierta con ariete en construcción y grúa | Banco de trabajo y madera → nave cubierta → ariete terminado → grúa y poleas → segundo taller y torre de asedio → taller blindado con hierro y oro |

## Bloque D — Edificios únicos
| Minibloque | Edificio (`id`) | Silueta reconocible | E1 → E6 |
|---|---|---|---|
| **D1** | Centro de Investigación (`techlab`) | Torre de estudio con telescopio y estantes | Casita con mesa de mapas → torre baja → telescopio → laboratorio con cristal → observatorio con cúpula → observatorio dorado con anillos |
| **D2** | Salón de Combate (`warhall`) | Gran sala con espadas cruzadas sobre la entrada | Sala de madera → piedra y estandartes → torreones → patio de armas → escalinata y trofeos → salón con cúpula dorada |
| **D3** | Forja de Almas (`soulforge`) | Yunque junto a una **esfera mágica** flotante (el activo de terceros ya es una esfera) | Yunque y brasa → fragua con chimenea → esfera pequeña sobre pedestal → anillos de runas → esfera grande y pilares → esfera dorada con halo. *Procedural alternativo; decide el dueño si convive con el GLB de Pixabay.* |
| **D4** | Prisión (`prison`) | Bloque de piedra con barrotes y torre de guardia | Celda con barrotes → bloque cerrado → patio con muro → torre de guardia → doble muro y puerta reforzada → fortaleza con remates de hierro |
| **D5** | Coliseo (`coliseum`) | Anillo de arcos con arena central | Valla circular → grada baja → arcos de piedra → segundo piso → estandartes y palco → anillo completo con arcos y columnas doradas |
| **D6** | Tesorería Real (`treasury`) | Edificio sólido con puerta de hierro y montón de oro | Caja fuerte pequeña → sala de piedra → puerta reforzada → pilas de oro → cúpula → cámara con cúpula y estatua dorada |

## Bloque E — Infraestructura
| Minibloque | Edificio (`id`) | Silueta reconocible | E1 → E6 |
|---|---|---|---|
| **E1** | Almacén (`storage`) | Nave con puerta grande, sacos y cajas | Cobertizo y 2 cajas → nave de madera → doble puerta y sacos → piso superior con polea → segunda nave → almacén de piedra con tejado y cerradura doradas |
| **E2** | Muralla (`wall`) | **Módulos:** tramo recto, torre de esquina, puerta | Empalizada de madera → muro de piedra → almenas → torres → matacanes → muro con remates dorados. *Hoy la muralla de `world3d.js` son bloques provisionales; esto la sustituiría en M3D-7, y debe encajar con las medidas del anillo a ±20 celdas.* |

## Orden sugerido y por qué
1. **B1** (granja) como piloto: forma simple, sirve para ajustar la receta.
2. **E2** (muralla), porque ya existe en pantalla y se vería el cambio de inmediato.
3. **D3** (Forja de Almas) si el dueño quiere su versión de 6 etapas.
4. Resto por bloques, de a un minibloque por orden, para no agotar tiempo.
