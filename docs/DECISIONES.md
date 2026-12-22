# Decisiones

## Fase 1

- **Física propia en lugar de Rapier.** La carretera de la fase 1 es recta y llana, así que basta un modelo arcade pequeño, fácil de ajustar y de probar. Rapier se incorporará en la fase 2, con la física completa.
- **Sin sonido.** El sonido del motor pertenece a la fase 2.
- **Calidades Baja y Media.** Baja es la inicial, pensada para el ordenador de referencia. La resolución interna baja sola si no se llega a 60 imágenes por segundo.
- **WebGPU con WebGL 2 como alternativa.** Añadir `?webgl` a la dirección obliga a usar WebGL 2.
- **Tráfico siempre superable.** Los coches de un mismo sentido nunca circulan en paralelo: siempre queda un carril libre en cada sentido.
- **Tiempo por control decreciente.** Empieza en 25 s y baja hasta 12 s cada 1,2 km, así que toda partida acaba terminando.
- **Arriesgar compensa:** cada pasada al límite da nitro y entre 0,3 y 0,6 s. El arcén limita la velocidad a 140 km/h para que no sea un carril libre.
- **La tecla R solo actúa** si el coche va muy despacio o está en la tierra, para que no evite choques.
- **Choque fuerte:** se vuelve al último control con un reintento menos. El reloj se detiene durante la escena del choque.
