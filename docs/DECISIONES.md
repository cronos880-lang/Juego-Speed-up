# Decisiones

## Fase 1

- **Física propia en lugar de Rapier.** La carretera de la fase 1 es recta y llana, así que basta un modelo arcade pequeño, fácil de ajustar y de probar. Rapier se incorporará en la fase 2, con la física completa.
- **Sin sonido.** El sonido del motor pertenece a la fase 2.
- **Calidades Baja (720p), Media (1080p, la inicial) y Alta (1440p).** El propietario midió 60 imágenes por segundo en Baja y Media en su portátil, así que se adelanta la calidad Alta, prevista para la fase 3. La resolución interna baja sola si no se llega a 60 imágenes por segundo.
- **WebGPU con WebGL 2 como alternativa.** Añadir `?webgl` a la dirección obliga a usar WebGL 2.
- **Tráfico siempre superable.** Los coches de un mismo sentido nunca circulan en paralelo: siempre queda un carril libre en cada sentido.
- **Tiempo por control decreciente.** Empieza en 25 s y baja hasta 12 s cada 1,2 km, así que toda partida acaba terminando.
- **Arriesgar compensa:** cada pasada al límite da nitro y entre 0,3 y 0,6 s. El arcén limita la velocidad a 140 km/h para que no sea un carril libre.
- **La tecla R solo actúa** si el coche va muy despacio o está en la tierra, para que no evite choques.
- **Choque fuerte:** se vuelve al último control con un reintento menos. El reloj se detiene durante la escena del choque.
- **Cámara «Sin coche»,** pedida por el propietario: no se dibuja nada del coche, ni su sombra.
- **Gráficos por programa:** cielo, asfalto, terreno y decorado se generan al cargar, sin descargar recursos de terceros.
- **Versión visible y actualización sola:** el menú muestra la versión, que se sube en `package.json` con cada entrega. Al abrir, el juego consulta `version.json` y, si el navegador tenía guardada una copia antigua, abre la nueva.
