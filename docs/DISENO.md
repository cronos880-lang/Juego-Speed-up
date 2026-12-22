# Documento de diseño de Speed-up

> **Borrador pendiente de aprobación.** Lo marcado como «Decidido» lo ha indicado el propietario. Todo lo demás es una propuesta que se puede cambiar.
> El juego no se empieza hasta que el propietario lo diga expresamente.

## 1. Decidido

- Arcade de carreras lineales de punto a punto, con tráfico, policía y eventos cinematográficos.
- Primero teclado, que se mantiene siempre; el volante se añade al terminar la fase 3.
- Uso personal.
- Presupuesto cero: solo herramientas y recursos gratuitos.
- La ambientación cambia según la carrera o el tramo.
- Hay contrincantes: no es un juego solo contrarreloj.
- Ordenador de referencia: el actual del propietario (ver apartado 13).
- Gráficos preparados para subir de calidad en un ordenador más potente.

## 2. Idea del juego

Un viaje de costa a costa por un país ficticio. Cada etapa termina donde empieza la siguiente. El jugador sale el último y debe ganar puestos, tiempo y distancia hasta la meta final.

Tres sensaciones guían cada decisión:

1. **Velocidad:** siempre parece que vas más rápido de lo que deberías.
2. **Riesgo:** pasar rozando el tráfico compensa.
3. **Viaje:** el paisaje, la hora y el clima cambian; no se repite un circuito.

## 3. Cómo se juega

Acelerar → arriesgar para llenar el nitro → usarlo para adelantar rivales → defender el puesto hasta la meta.

**Nitro.** Se llena al pasar cerca del tráfico, derrapar, circular en sentido contrario y coger rebufo. Se gasta mientras se mantiene pulsado Espacio.

**Tiempo.** Solo en las carreras contra el tiempo: cuenta atrás que se amplía en cada punto de control.

**Se gana** al llegar a meta cumpliendo el objetivo de la etapa. **Se pierde** si no se alcanza el puesto exigido, si se acaba el tiempo en las pruebas que lo tienen, si la policía detiene el coche o si no quedan reintentos.

**Choques.** Un roce quita velocidad. Un choque fuerte muestra una cámara lenta breve y devuelve el coche al último punto de control, gastando uno de los reintentos de la etapa (propuesta: 5).

## 4. Tipos de prueba

**Todas las etapas tienen contrincantes.** El tiempo es un añadido en algunas, nunca el único objetivo.

| Tipo | Objetivo | ¿Cuenta atrás? |
|---|---|---|
| Carrera | Terminar en el puesto exigido o mejor, contra 5 a 7 rivales | No |
| Carrera contra el tiempo | Adelantar rivales **y** llegar a cada control a tiempo | Sí |
| Duelo | Ganar a un rival principal con personalidad propia | No |
| Huida | Escapar de la policía, que también persigue a los rivales | No |

## 5. Etapas y ambientación

| Etapa | Lugar | Momento y clima | Prueba | Lo que la distingue |
|---|---|---|---|---|
| 1 | Autopista costera | Atardecer | Carrera | Fácil, para aprender |
| 2 | Desierto | Mediodía, polvo | Carrera contra el tiempo | Rectas muy rápidas; tormenta de arena |
| 3 | Ciudad | Noche, neones | Huida | Tráfico denso y bloqueos |
| 4 | Montaña | Amanecer, niebla | Duelo | Curvas cerradas y derrapes; desprendimiento |
| 5 | Bosque | Lluvia | Carrera | Menos agarre |
| 6 | Puerto de nieve | Tarde, nevada | Carrera contra el tiempo | Agarre muy bajo; avalancha |
| 7 | Gran ciudad final | Noche con tormenta | Duelo y huida | Reúne todo lo anterior |

- La ambientación se define con datos (luz, cielo, niebla, clima, agarre, decorado y tráfico), así que crear una nueva no obliga a cambiar el programa.
- Una misma etapa puede pasar de un ambiente a otro de forma gradual.
- **Fase 1:** una sola ambientación, atardecer.
- **Fase 3 (tramo de muestra):** la etapa 1.

## 6. Conducción

- Arcade: fácil de llevar, con peso. Sin averías mecánicas ni reglajes complejos.
- Derrape con freno de mano, con ayuda para mantenerlo y salir de él.
- Cambio automático; manual opcional cuando llegue el volante.
- Cámaras: persecución cercana, persecución lejana y capó. La interior se valorará al añadir el volante.
- Velocidad percibida: campo de visión más abierto, desenfoque, vibración leve, viento y objetos cerca de la carretera. El desenfoque y la vibración se podrán desactivar.

## 7. Coches

Diseños ficticios, sin marcas reales. Se desbloquean avanzando.

| Clase | Carácter |
|---|---|
| Deportivo | Equilibrado; coche inicial |
| Muscle | Mucha aceleración, derrapa con facilidad |
| Superdeportivo | Máxima velocidad, exige precisión |

## 8. Tráfico, rivales y policía

- **Tráfico:** turismos, furgonetas y camiones en ambos sentidos. Respetan su carril, frenan y cambian de carril avisando con el intermitente. Siempre debe quedar un hueco por el que pasar.
- **Rivales:** siguen trazadas, esquivan el tráfico, usan nitro, adelantan, cierran el paso y cometen errores. La ayuda para mantener la carrera igualada será moderada.
- **Personalidades:** agresivo (embiste y arriesga), limpio (constante y preciso) y oportunista (aprovecha el rebufo y tus errores). Los rivales principales tienen nombre y coche propios y reaparecen durante el viaje.
- **Policía:** aumenta en tres niveles: persecución, embestidas y bloqueos con hueco de escape.

## 9. Eventos cinematográficos

Desprendimientos, avalanchas, puentes o helicópteros que ocurren **mientras se conduce**. El jugador mantiene el control salvo en tomas muy breves, que se pueden saltar. Cada uno avisa con tiempo para reaccionar.

## 10. Pantalla y menús

- **En carrera:** velocidad, nitro, tiempo, distancia, puesto y nivel policial.
- **Menús:** jugar, elegir etapa, garaje, opciones y controles.
- **Opciones:** calidad gráfica, sonido, teclas, efectos de cámara y dificultad.
- Todo en español. La partida se guarda en el propio ordenador.

## 11. Presupuesto cero

- Programas y bibliotecas gratuitos y de código abierto; Blender para modelos.
- Recursos con licencia CC0 como primera opción. Fuentes previstas: Poly Haven, ambientCG, Kenney y los sonidos CC0 de Freesound.
- Cada recurso externo se anotará en `docs/CREDITOS.md` con autor, origen y licencia, comprobada antes de añadirlo.
- Carretera, terreno, edificios y parte del decorado se generan por programa.
- **Consecuencia:** el punto más difícil serán los coches detallados y el sonido de motor. Se apuesta por un estilo propio y coherente, apoyado en luz, clima y efectos, en lugar de fotorrealismo.

## 12. Estructura prevista del proyecto

```
docs/            plan, diseño, decisiones y créditos
public/          modelos, texturas y sonidos
src/
  nucleo/        bucle del juego, estados y configuración
  controles/     teclado, mando y volante
  vehiculo/      física, derrape y nitro
  carretera/     trazado, terreno y decorado
  ambiente/      luz, cielo y clima
  trafico/       vehículos civiles
  rivales/       oponentes
  policia/       persecuciones y bloqueos
  eventos/       escenas cinematográficas
  carrera/       reglas, tiempo y progreso
  camara/
  audio/
  interfaz/      marcadores y menús
  datos/         etapas, coches y ambientaciones
pruebas/         pruebas automáticas
```

Reglas: la física avanza a paso fijo, independiente de las imágenes por segundo; los valores ajustables van en `datos/`; la lógica se puede probar sin gráficos.

## 13. Rendimiento

**Ordenador de referencia:** portátil con Windows, Intel Core i5-1035G1 (4 núcleos), 8 GB de memoria, gráfica integrada Intel UHD y NVIDIA GeForce serie MX300. Es un equipo modesto para juegos 3D y condiciona el diseño desde el principio.

- Objetivo: 60 imágenes por segundo a 1280×720 con calidad baja o media; mínimo aceptable, 30 estables.
- La resolución interna baja sola si el ritmo cae.
- Desenfoque de movimiento, reflejos y sombras de calidad alta, desactivados por defecto en este equipo.
- Modelos sencillos a distancia, piezas de decorado repetidas de forma eficiente y texturas comprimidas.
- Memoria limitada: solo se carga el tramo cercano.
- Número de rivales y de tráfico fijado para que funcione en este equipo.
- Se comprobará que el juego usa la gráfica NVIDIA y no la integrada.
- Los límites concretos se fijarán midiendo el prototipo en este ordenador.

### Gráficos ampliables

El mismo juego debe verse mejor en un ordenador más potente, sin rehacerlo.

| | Baja | Media | Alta | Ultra |
|---|---|---|---|---|
| **Equipo** | Portátil actual | Portátil actual, si llega | Gráfica dedicada de gama media | Gráfica dedicada potente |
| **Resolución** | 720p | 720p a 900p | 1080p | 1440p o 4K |
| **Sombras** | Simples | Medias | Detalladas | Detalladas y lejanas |
| **Reflejos** | Fijos | Fijos | En coches y asfalto mojado | Máxima calidad |
| **Efectos** | Mínimos | Resplandor de luces | + desenfoque y oclusión ambiental | Todos, a máxima calidad |
| **Modelos y texturas** | Ligeros | Medios | Detallados | Máximo detalle |
| **Distancia y decorado** | Corta | Media | Larga | Muy larga |

- **Detección inicial:** una prueba breve propone el nivel. Siempre se puede cambiar, también ajuste por ajuste.
- **Recursos en varias calidades:** cada modelo y textura se guarda con su mejor versión gratuita disponible y se generan de ella las ligeras. Solo se descargan las del nivel elegido.
- **Materiales y luz realistas (PBR)** desde el principio, para que el juego gane al subir de nivel.
- **Imágenes por segundo sin límite fijo:** aprovecha pantallas de 120 o 144 Hz.
- **Misma partida en todos los niveles:** física, rivales, reglas y tráfico que afecta a la carrera son iguales; solo cambia lo visual.
- **Orden de trabajo:** Baja y Media se prueban en cada fase. Alta se incorpora en la fase 3 y Ultra en la 7. Ambas necesitan un equipo potente para validar su rendimiento.

## 14. Pendiente de aprobar

- [ ] Idea del viaje y las siete etapas.
- [ ] Reglas de choque y número de reintentos.
- [ ] Estilo visual propio en lugar de fotorrealismo.
- [ ] Clases de coche.
- [ ] Niveles gráficos de Baja a Ultra.
- [ ] Rivales: cantidad, personalidades y tipos de prueba.
