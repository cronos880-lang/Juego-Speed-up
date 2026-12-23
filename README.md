# Speed-up

Juego de conducción arcade en 3D: carreras de punto a punto, alta velocidad, tráfico, persecuciones policiales y eventos cinematográficos.

**Estado:** fase 2, conducción: física, derrape, cámara, coches, sonido, primer rival y carrera corta.

## Modos

- **Carrera:** 6 km contra un rival, con tres dificultades. Gana quien cruza antes la meta. Chocar hace perder tiempo, pero no elimina.
- **Contra el tiempo:** llegar lo más lejos posible, pasando cada control antes de que se acabe el tiempo.

En el menú se elige también el sonido del motor.

## Teclas

| Tecla | Acción |
|---|---|
| W / ↑ | Acelerar |
| S / ↓ | Frenar y marcha atrás |
| A, D / ←, → | Girar |
| Espacio | Nitro |
| Mayús / X | Freno de mano; con giro, derrapa. Después basta con gas y giro para seguir de lado |
| C | Cambiar de cámara |
| R | Volver al carril |
| M | Quitar o poner el sonido |
| Esc / P | Pausa |
| F | Mostrar imágenes por segundo |

Si al pulsar varias veces Mayús Windows ofrece activar las «teclas especiales», usa X o desactiva ese atajo en Configuración → Accesibilidad → Teclado.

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
