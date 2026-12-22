# Documento de diseño de Speed-up

> **Borrador pendiente de aprobación.** Lo marcado como «Decidido» lo ha indicado el propietario. Todo lo demás es una propuesta que se puede cambiar.
> El juego no se empieza hasta que el propietario lo diga expresamente.

## 1. Decidido

- Arcade de carreras lineales de punto a punto, con tráfico, policía y eventos cinematográficos.
- Primero teclado, que se mantiene siempre; el volante se añade al terminar la fase 3.
- Uso personal.
- Presupuesto cero: solo herramientas y recursos gratuitos.
- La ambientación cambia según la carrera o el tramo.
- Ordenador de referencia: el actual del propietario (falta anotar gráfica y sistema).

## 2. Idea del juego

Un viaje de costa a costa por un país ficticio. Cada etapa termina donde empieza la siguiente. El jugador sale el último y debe ganar puestos, tiempo y distancia hasta la meta final.

Tres sensaciones guían cada decisión:

1. **Velocidad:** siempre parece que vas más rápido de lo que deberías.
2. **Riesgo:** pasar rozando el tráfico compensa.
3. **Viaje:** el paisaje, la hora y el clima cambian; no se repite un circuito.

## 3. Cómo se juega

Acelerar → arriesgar para llenar el nitro → usarlo para adelantar o ganar tiempo → llegar al siguiente control.

**Nitro.** Se llena al pasar cerca del tráfico, derrapar, circular en sentido contrario y coger rebufo. Se gasta mientras se mantiene pulsado Espacio.

**Tiempo.** Cuenta atrás que se amplía en cada punto de control.

**Se gana** al llegar a meta cumpliendo el objetivo de la etapa. **Se pierde** si se acaba el tiempo, si la policía detiene el coche o si no quedan reintentos.

**Choques.** Un roce quita velocidad. Un choque fuerte muestra una cámara lenta breve y devuelve el coche al último punto de control, gastando uno de los reintentos de la etapa (propuesta: 5).

## 4. Tipos de prueba

| Tipo | Objetivo |
|---|---|
| Adelantamientos | Ganar cierto número de puestos antes de meta |
| Contrarreloj | Llegar a cada control antes de que acabe el tiempo |
| Duelo | Ir por delante de un rival al terminar el tramo |
| Huida | Escapar de la policía hasta la meta |

## 5. Etapas y ambientación

| Etapa | Lugar | Momento y clima | Prueba | Lo que la distingue |
|---|---|---|---|---|
| 1 | Autopista costera | Atardecer | Adelantamientos | Fácil, para aprender |
| 2 | Desierto | Mediodía, polvo | Contrarreloj | Rectas muy rápidas; tormenta de arena |
| 3 | Ciudad | Noche, neones | Huida | Tráfico denso y bloqueos |
| 4 | Montaña | Amanecer, niebla | Duelo | Curvas cerradas y derrapes; desprendimiento |
| 5 | Bosque | Lluvia | Adelantamientos | Menos agarre |
| 6 | Puerto de nieve | Tarde, nevada | Contrarreloj | Agarre muy bajo; avalancha |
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
- **Rivales:** siguen trazadas, esquivan el tráfico y cometen errores. La ayuda para mantener la carrera igualada será moderada.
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

- Objetivo: 60 imágenes por segundo a 1080p en el ordenador de referencia.
- Calidad baja, media y alta, con reducción automática de resolución si el ritmo cae.
- Los límites concretos se fijarán midiendo el prototipo en ese ordenador.

## 14. Pendiente de aprobar

- [ ] Idea del viaje y las siete etapas.
- [ ] Reglas de choque y número de reintentos.
- [ ] Estilo visual propio en lugar de fotorrealismo.
- [ ] Clases de coche.
- [ ] Tarjeta gráfica y sistema del ordenador de referencia.
