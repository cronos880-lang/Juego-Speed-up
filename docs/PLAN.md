# Plan de trabajo de Speed-up

> **No se pasa de una fase a la siguiente sin el visto bueno del propietario del proyecto.**

## Objetivo

Un juego completo, jugable y de acabado profesional, desarrollado a largo plazo. Conducción arcade con carreras lineales de punto a punto, inspirada en el género de *Need for Speed: The Run*, sin usar sus marcas, coches ni música.

- Se empieza jugando con **teclado**, que se mantiene siempre.
- El **volante** se añade al terminar la fase 3.
- El nivel de referencia es un arcade independiente muy cuidado, no el de un gran estudio.

## Tecnología propuesta

| Parte | Tecnología |
|---|---|
| Plataforma | Web, abierta con un enlace; más adelante, versión de Windows |
| Lenguaje | TypeScript |
| Gráficos | Three.js (WebGPU, con WebGL 2 como alternativa) |
| Física | Rapier |
| Controles | Un único sistema para teclado, mando y volante |

## Fases

**Situación:** fase 0 terminada. Fase 1 aprobada. Fase 2 en curso: física, derrape y cámara entregados y valorados; golpes, derrape y coches aprobados. Carrera corta, rival con tres dificultades, embestidas y seis motores entregados y valorados (0.4.1). Pendiente del visto bueno para cerrar la fase.

Cada fase, desde la 1, termina con una versión jugable. No se pasa a la siguiente sin el visto bueno del propietario.

| Fase | Resultado | Se aprueba cuando… |
|---|---|---|
| **0. Diseño** | Documento del juego y estructura del proyecto | El diseño está aprobado |
| **1. Prototipo** | Ver detalle más abajo, solo con teclado | Conducir ya es divertido |
| **2. Conducción** | Física, derrape, cámara y sonido de motor, ajustados para teclado; **primer rival sencillo** | El coche se controla bien y competir contra el rival es divertido |
| **3. Tramo de muestra** | Una carrera corta **contra varios rivales** con calidad final; al terminarla, se añade el volante | La calidad es la deseada y el volante responde |
| **4. Carreras** | Rutas con curvas, rivales con personalidad, tráfico inteligente y choques | Hay carreras completas de A a B |
| **5. Policía y cine** | Persecuciones, bloqueos y eventos cinematográficos | Funcionan sin cortar el ritmo |
| **6. Contenido** | Etapas, coches, progresión, menús y guardado | Se juega de principio a fin |
| **7. Lanzamiento** | Optimización, pruebas y versión de Windows | Está listo para publicar |

Desde que se añada el volante, cada versión se prueba con teclado y con volante.

### Detalle de la fase 1

1. Carretera recta infinita en 3D con estética nocturna o de atardecer.
2. Coche controlable con flechas o WASD, con sensación de velocidad, derrape sencillo y barra de nitro.
3. Tráfico sencillo en ambos sentidos que hay que esquivar.
4. Temporizador de cuenta atrás y marcador de distancia recorrida.

## Teclas previstas

| Tecla | Acción |
|---|---|
| W / ↑ | Acelerar |
| S / ↓ | Frenar y marcha atrás |
| A, D / ←, → | Girar |
| Espacio | Nitro |
| Mayús o X | Freno de mano, para derrapar |
| C | Cambiar de cámara |
| R | Volver a la carretera |
| M | Quitar o poner el sonido |
| Esc o P | Pausa |

## Controles

- **Giro progresivo:** con teclado, el juego suaviza el giro y lo reduce a alta velocidad.
- **Entrada común:** el coche recibe valores graduales de giro, gas y freno, vengan del dispositivo que vengan. Así el volante no obliga a rehacer la conducción, solo a ajustarla.
- **Volante:** necesita calibración, porque cada modelo numera sus ejes de forma distinta.
- **Riesgo, fuerza en el volante (*force feedback*):** no se ha encontrado una solución web ya probada. Se probará en la fase 3; si falla, se buscará la solución en la versión de Windows.

## Calidad

- Código en módulos separados: vehículo, tráfico, policía, interfaz, etc.
- Objetivo de 60 imágenes por segundo a 1280×720 en el ordenador de referencia.
- Pruebas automáticas en cada versión; la sensación de conducción la valora una persona.
- Modelos, sonido y música siempre con licencia válida.
- Decisiones y tareas pendientes escritas en este repositorio.

## Decidido

- Uso personal.
- Presupuesto cero: solo herramientas y recursos gratuitos.
- Ambientación variable según la carrera o el tramo.
- Hay contrincantes: no es un juego solo contrarreloj.
- Ordenador de referencia: el actual del propietario, descrito en el [diseño](DISENO.md).
- Gráficos ampliables: niveles Baja, Media, Alta y Ultra para aprovechar un ordenador más potente.

## Pendiente de decidir

- [ ] Modelo de volante, pedales y cambio (antes de terminar la fase 3).
