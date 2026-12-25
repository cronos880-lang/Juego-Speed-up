# Plan de trabajo de Speed-up

> **No se pasa de una fase a la siguiente sin el visto bueno del propietario del proyecto.**

## Objetivo

Un juego completo, jugable y de acabado profesional, desarrollado a largo plazo. Conducción arcade con carreras lineales de punto a punto, inspirada en el género de *Need for Speed: The Run*, sin usar sus marcas, coches ni música.

- Se empieza jugando con **teclado**, que se mantiene siempre.
- **Mando** y **volante** se añaden al empezar la fase 3, a petición del propietario.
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

**Situación:** fase 0 terminada. Fases 1, 2 y 3 terminadas. Fase 4 en curso: ver sus entregas más abajo.

**Punto de inflexión:** la rama `punto-de-inflexion-0.9.0` guarda el juego tal como estaba antes de los escenarios nuevos, por si hay que volver.

Cada fase, desde la 1, termina con una versión jugable. No se pasa a la siguiente sin el visto bueno del propietario.

| Fase | Resultado | Se aprueba cuando… |
|---|---|---|
| **0. Diseño** | Documento del juego y estructura del proyecto | El diseño está aprobado |
| **1. Prototipo** | Ver detalle más abajo, solo con teclado | Conducir ya es divertido |
| **2. Conducción** | Física, derrape, cámara y sonido de motor, ajustados para teclado; **primer rival sencillo** | El coche se controla bien y competir contra el rival es divertido |
| **3. Tramo de muestra** | Una carrera corta con curvas, varios decorados y **varios rivales**, con calidad final; mando y volante | La calidad es la deseada, y el mando y el volante responden |
| **4. Carreras** | Más rutas, rivales con personalidad, tráfico inteligente y choques | Hay carreras completas de A a B |
| **5. Policía y cine** | Persecuciones, bloqueos y eventos cinematográficos | Funcionan sin cortar el ritmo |
| **6. Contenido** | Etapas, coches, progresión, menús y guardado | Se juega de principio a fin |
| **7. Lanzamiento** | Optimización, pruebas y versión de Windows | Está listo para publicar |

Cada versión se prueba con teclado y con mando simulado; el volante real lo prueba el propietario.

### Entregas de la fase 3

1. **0.5:** curvas, subidas, bajadas y túneles; mando y volante. *Entregada; la 0.5.2 añade dos tramos revirados donde hay que frenar, y el patinazo si se entra pasado. Aprobada.*
2. **0.6:** decorados: bosque y ciudad. *La 0.6.0 se veía falsa y bajaba de 60 imágenes por segundo; la 0.6.1 usa fotografías reales y pesa menos. El bosque gusta; la 0.6.2 rehace la ciudad y aligera la calidad Alta. En el portátil, Alta no baja de 54 imágenes por segundo.*
3. **0.7:** varios rivales y más deportivos: uno, tres o cinco rivales y ocho coches. Con la 0.7.1, más giro a alta velocidad y derrape al frenar en curva. *Aprobado.*
4. **0.8:** acabado gráfico, con una calidad superior para ordenadores con más tarjeta gráfica. *Aprobado: sin tirones y con mejor conducción desde la 0.8.4.*
5. **0.9:** coches con mucha más calidad (pintura, luces, llantas y sombras), golpes grabados de verdad y conducción afinada al entrar pasado en curva. *Con ella se cierra la fase: el propietario pidió guardarla como punto de inflexión.*

### Entregas de la fase 4

1. **0.10:** segunda ruta, desierto y nieve: llanura con mesetas, cañón revirado y puerto nevado, unidos por túneles. La ruta se elige en el menú y cada una guarda sus marcas. *Pendiente de valorar.*
2. **0.11:** tercera ruta, ciudad y puerto: avenidas a pleno día, muelles con barcos, grúas y contenedores, y un puente atirantado sobre la bahía. *Pendiente de valorar.*
3. **0.12:** cuarta ruta, puerto de montaña, pedida por el propietario: un carril por sentido, bosque denso, alta montaña, un viaducto y cinco túneles. *Pendiente de valorar.*
4. Después: rivales con personalidad y tráfico más listo.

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
- **Volante y mandos sin reconocer:** un asistente aprende los controles, porque cada modelo los numera de forma distinta. Se guarda en el navegador.
- **Riesgo, fuerza en el volante (*force feedback*):** no se ha encontrado una solución web ya probada. El navegador no la ofrece para volantes. Se intentará con otra vía (WebHID) cuando el volante esté probado; si falla, quedará para la versión de Windows.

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

- [ ] Modelo exacto del otro mando de PlayStation.
- [ ] Probar el volante real, un Thrustmaster T128 de PlayStation: el propietario lo hará más adelante.
