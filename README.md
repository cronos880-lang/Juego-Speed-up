# Speed-up

Juego de conducción arcade en 3D: carreras de punto a punto, alta velocidad, tráfico, persecuciones policiales y eventos cinematográficos.

**Estado:** fase 4, rutas. Cuatro carreteras a elegir en el menú: costa (mar, ciudad y bosque), desierto y nieve (llanura, cañón y puerto nevado), ciudad y puerto (avenidas de día, muelles y un gran puente) y puerto de montaña (un solo carril por sentido, bosque denso, alta montaña y cinco túneles). Carreras de hasta seis coches, con teclado, mando o volante.

## Modos

- **Carrera:** 6 km contra uno, tres o cinco rivales, con tres dificultades y a elegir coche. Gana quien cruza antes la meta. Chocar hace perder tiempo, pero no elimina.
- **Contra el tiempo:** llegar lo más lejos posible, pasando cada control antes de que se acabe el tiempo.

En el menú se elige también el sonido del motor.

## Teclas

| Tecla | Acción |
|---|---|
| W / ↑ | Acelerar |
| S / ↓ | Frenar y marcha atrás |
| A, D / ←, → | Girar |
| Espacio | Nitro |
| Mayús / X | Freno de mano; con giro, derrapa. Frenar en plena curva también cruza el coche. Después basta con gas y giro para seguir de lado |
| C | Cambiar de cámara |
| R | Volver al carril |
| M | Quitar o poner el sonido |
| Esc / P | Pausa |
| F | Mostrar imágenes por segundo |

Si al pulsar varias veces Mayús Windows ofrece activar las «teclas especiales», usa X o desactiva ese atajo en Configuración → Accesibilidad → Teclado.

## Mando y volante

El teclado funciona siempre, también con un mando conectado. Conéctalo, pulsa un botón y abre «Mando o volante» en el menú para comprobarlo.

| Mando de PS4 | Acción |
|---|---|
| Palanca izquierda | Girar |
| R2 / L2 | Acelerar / frenar |
| ✕ | Nitro; en los menús, aceptar |
| □ | Freno de mano |
| △ | Cambiar de cámara |
| Share | Volver al carril |
| Options | Pausa |
| Cruceta | Moverse por los menús |

Los volantes y los mandos que el navegador no reconoce se configuran una vez con «Configurar»: el juego pide cada movimiento y lo aprende. De momento, el volante no hace fuerza.

Correr por el arcén o la tierra frena el coche. Pasar rozando el tráfico da nitro y, contra el tiempo, algunas décimas más.

## Documentos

- [Plan de trabajo](docs/PLAN.md)
- [Documento de diseño](docs/DISENO.md) (aprobado)
- [Decisiones](docs/DECISIONES.md)
- [Créditos y licencias](docs/CREDITOS.md)

## Desarrollo

Necesita Node.js 22 o posterior.

```bash
npm install
npm run dev     # juego en local
npm test        # pruebas automáticas
npm run build   # versión para publicar, en dist/
```

Cada cambio en `main` se prueba y se publica solo en GitHub Pages.
