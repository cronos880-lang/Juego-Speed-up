# Decisiones

## Fase 1

- **Física propia en lugar de Rapier.** La carretera de la fase 1 es recta y llana, así que basta un modelo arcade pequeño, fácil de ajustar y de probar. Rapier se incorporará en la fase 2, con la física completa.
- **Sin sonido.** El sonido del motor pertenece a la fase 2.
- **Calidades Baja (720p), Media (1080p, la inicial), Alta (1440p) y, desde la vuelta a los gráficos, Ultra (2160p).** El propietario midió 60 imágenes por segundo en Baja y Media en su portátil, así que se adelanta la calidad Alta, prevista para la fase 3. La resolución interna baja sola si no se llega a 60 imágenes por segundo.
- **WebGPU con WebGL 2 como alternativa.** Añadir `?webgl` a la dirección obliga a usar WebGL 2.
- **Tráfico siempre superable.** Los coches de un mismo sentido nunca circulan en paralelo: siempre queda un carril libre en cada sentido.
- **Tiempo por control decreciente.** Empieza en 25 s y baja hasta 12 s cada 1,2 km, así que toda partida acaba terminando.
- **Arriesgar compensa:** cada pasada al límite da nitro y entre 0,3 y 0,6 s. El arcén limita la velocidad a 140 km/h para que no sea un carril libre.
- **La tecla R solo actúa** si el coche va muy despacio o está en la tierra, para que no evite choques.
- **Choque fuerte:** se vuelve al último control con un reintento menos. El reloj se detiene durante la escena del choque.
- **Cámara «Sin coche»,** pedida por el propietario: no se dibuja nada del coche, ni su sombra.
- **Gráficos por programa:** cielo, asfalto, terreno y decorado se generan al cargar, sin descargar recursos de terceros.
- **Versión visible y actualización sola:** el menú muestra la versión, que se sube en `package.json` con cada entrega. Al abrir, el juego consulta `version.json` y, si el navegador tenía guardada una copia antigua, abre la nueva.

## Fase 2

- **Física con Rapier y conducción arcade.** El coche es un cuerpo físico con cuatro muelles. El modelo arcade de la fase 1, que gustó, decide a qué velocidad quiere ir, y los neumáticos lo llevan hacia ella con una fuerza limitada: se conduce igual, pero tiene peso y los golpes lo desvían de verdad.
- **Las reglas deciden qué es un choque; la física, cómo acaba.** Se mantienen los márgenes a favor del jugador: un roce lateral nunca es un choque. En un choque los coches salen despedidos con sus masas reales.
- **El tráfico cercano tiene cuerpo físico.** Lo lleva su conductor hasta que recibe un golpe; después vuelve a su carril si no ha quedado averiado.
- **Derrape:** se inicia con freno de mano y giro, y se mantiene con gas y giro. Contravolantear lo cierra; si se insiste con el freno de mano, cambia de lado. Solo da nitro con velocidad y ángulo.
- **Motor y golpes con grabaciones reales** (0.2.1). El sonido calculado de la 0.2.0 resultaba retro y metálico. Ahora se cortan ciclos completos de aceleraciones reales a varias vueltas y se encadenan en desorden, todos en la misma fase. El derrape, que gustó, el viento, la tierra y el nitro siguen siendo calculados. Un eco corto de exterior da distancia. Los golpes se rehicieron en la 0.9.0: los primeros duraban demasiado, sonaban igual flojos que fuertes y el eco, hecho de rebotes sueltos, los volvía de tubo. Ahora son capas de choques, puertas y capós de coche reales, con plástico y chapa rotos de otros objetos, cortas y sin notas sostenidas, y la fuerza decide cuánto cruje, se rompe y cae; el eco de los golpes es difuso.
- **Coches parecidos a modelos reales** (0.2.1), pedido por el propietario: el juego es para uso personal. Los modelos son de otros autores, con licencia CC BY 4.0, y se aligeran con los programas de `herramientas/`. Esa licencia cubre el modelo, no las marcas ni los emblemas de los fabricantes: si algún día el juego se difunde o se vende, habrá que sustituirlos.
- **Tráfico en dos niveles de detalle:** cada vehículo usa la versión ligera a partir de 42 m.
- **Tres motores para elegir en el menú** (0.3.0). El de la 0.2.1 no convencía. Cada uno sale de grabaciones distintas y se oye una muestra al elegirlo. Las vueltas y la fuerza varían un poco todo el tiempo, y a ritmo constante el motor se relaja, para que no suene a bucle. El rival lleva siempre otro motor, que se oye según su distancia y su lado.
- **Once modelos de tráfico** (0.3.0), con su tamaño y su peso reales y con los colores que les pegan. Los camiones siguen siendo un 13 % del tráfico.
- **Primer rival** (0.3.0). Conduce el mismo coche físico que el jugador, con las mismas reglas de choque: no es un decorado sobre raíles. Esquiva, adelanta, coge rebufo, gasta nitro, a veces cierra el paso y cada 8 a 20 segundos se despista, así que también se estrella.
- **Rival más duro y con tres dificultades** (0.4.0). El de la 0.3.0 era demasiado fácil: levantaba el pie en cuanto se escapaba. Ahora corre más que antes, usa más nitro, falla menos, se pone delante para cerrar el paso y, si van en paralelo, embiste de costado. No embiste si hay tráfico al que pueda lanzar al jugador. Por defecto va en Difícil.
- **Ayuda moderada:** el rival afloja cuando se escapa para que haya pelea, menos en los últimos 1.200 m, y aprieta si se queda atrás. En 28 carreras por nivel, un conductor automático impecable con mucho nitro gana 16 en Normal, 7 en Difícil y 4 en Experto.
- **Seis motores** (0.4.1): los tres de la 0.3.0, sin tocar, y tres nuevos. El «V2 americano» de la 0.4.0 se retiró porque no convenció. Al preparar los sonidos, los motores nuevos van al final para que los anteriores salgan idénticos.
- **Carrera corta de 6 km:** chocar no gasta reintentos ni devuelve al control; se sigue donde se estaba y se pierde tiempo. Si el rival llega antes, quedan 30 segundos para terminar. El modo contra el tiempo se conserva igual.
- **Rival muy lejos:** a más de 500 m avanza sin física, porque allí no hay suelo ni tráfico.

## Fase 3

- **Curvas y cuestas doblando el dibujo** (0.5.0). La física sigue trabajando con avance y posición lateral, como en una carretera recta; la tarjeta gráfica coloca cada punto en su sitio de la curva, y el coche nota que el camino gira bajo él: quien no gira, se va hacia fuera. Así el tráfico, el rival y los golpes conservan lo que ya gustaba.
- **Carretera de la costa:** 7,3 km diseñados a mano que se repiten, con cuestas de hasta el 9 %. Las curvas amplias tienen más de 235 m de radio; hay dos tramos revirados con ocho curvas cerradas de unos 80 a 115 m. Todas se avisan con paneles, y las cerradas además con señal de peligro 110 m antes.
- **Subidas, bajadas y túneles,** pedidos por el propietario. Cuesta arriba el coche corre menos y cuesta abajo, más; igual para el rival. Dos túneles de más de 300 m atraviesan montañas: dentro no llega el sol, las lámparas van aclarando el coche al pasar y el motor retumba.
- **Curvas amplias a fondo, curvas cerradas frenando** (0.5.2). En la 0.5.0 no se podía ir a fondo y en la 0.5.1 era demasiado fácil; el propietario pidió más realismo en carretera revirada. Un peralte simulado ayuda en las amplias y casi desaparece en las cerradas.
- **Patinazo:** si se entra pasado, el coche se cruza solo, echa humo, chirría, pierde velocidad y se abre. Entrar un 20 % pasado se salva levantando el pie; seguir a fondo acaba en la valla. No cambia el derrape con freno de mano.
- **La ladera se encoge en los puertos:** en una curva cerrada, el paisaje lejano del lado de dentro se cruzaría con la carretera, así que allí se acerca. Lo hacen igual la tarjeta gráfica y la cámara.
- **El rival corrige si se abre en una curva** y frena si no puede con ella. Con las curvas, un conductor automático impecable gana 11 de 16 carreras en Normal, 9 en Difícil y 4 en Experto.
- **Mando y volante** (0.5.0). Los mandos que el navegador reconoce funcionan sin configurar. Los demás se aprenden con un asistente y se guardan por nombre. El teclado no se desactiva nunca. Si el mando se desconecta mientras se usa, el juego se pausa.

## Decorados (0.6)

- **Una carrera, tres ambientes:** costa, ciudad al anochecer y bosque de montaña, y vuelta a la costa hasta la meta. Se cambia de uno a otro dentro de los túneles, donde no se ve; del bosque a la costa, poco a poco. Las curvas del puerto quedan en el bosque.
- **`pesos(s)`** dice cuánto hay de cada ambiente en cada metro. De ahí salen la luz, la niebla, el terreno y qué se coloca. Añadir un ambiente es añadir una zona, su aire y su decorado.
- **Terreno fijo por trozos:** antes se repetía cada 280 m; ahora cubre toda la vuelta y solo se dibuja lo cercano.
- **Fotografías en lugar de dibujos** (0.6.1). La 0.6.0 generaba fachadas, hojas y comercios por programa y al propietario le parecieron muy falsos. Ahora son fotos y modelos CC0 de ambientCG y Poly Haven, que él autorizó descargar.
- **Árboles fotografiados:** los modelos reales tienen hasta 7,8 millones de triángulos. Se fotografían una vez de lado, con su relieve, y en el juego son una lámina de pocos triángulos que gira hacia la cámara y recibe la luz según ese relieve. Se ven mejor que las ramas dibujadas y cuestan la mitad.
- **Contra los tirones** (0.6.1): el propietario medía caídas a 21 y 40 imágenes por segundo. Se prepara todo antes de empezar, dibujando una imagen con todo a la vista; cada fila de decorado calcula solo lo que entra por el fondo; la ciudad no calcula sombras del sol; y la resolución automática ya no se rinde durante 45 s si la zona nueva pesa más.
- **Una calle con vida** (0.6.2). A la ciudad de la 0.6.1 le faltaba realismo, según el propietario. Ahora hay cruces con calles laterales, semáforos y pasos de peatones, coches aparcados, vallas de carrera, escaleras de incendios y escaparates hundidos de verdad entre pilastras, cada uno con su rótulo.
- **Reflejos en el asfalto sin dibujar la calle dos veces** (0.6.2): el asfalto sigue el rayo reflejado hasta el plano de las fachadas y mira qué foto hay allí. Los cristales reflejan el color del cielo.
- **Alta a 24 imágenes por segundo** (medido por el propietario en la 0.6.1; Media iba a 50-60). Causa probable, reproducida en simulación: el ajuste automático se quedaba a resolución completa, a 22-24, durante casi medio minuto. Se ha rehecho. Los rayos de sol se calculan en una imagen pequeña, el desenfoque solo donde se nota, todo se pinta de delante a atrás y los huecos vacíos del decorado ya no se envían a la tarjeta gráfica.
- **`?medir`** en la dirección abre una prueba que mide cada paisaje y cada efecto en el ordenador real. Aquí no hay tarjeta gráfica con la que comprobarlo.

## Varios rivales y más coches (0.7)

- **Hasta cinco rivales con nombre y carácter,** elegibles (1, 3 o 5). El primero de la lista corre igual que el rival único de antes, así que el duelo que gustó sigue igual. Los demás son algo más lentos o pelean, se despistan y se escapan de otra forma: están en `src/rivales/pilotos.ts`.
- **El jugador sale el último.** Solo un rival cada vez va a por él: con cinco a la vez sería injusto.
- **Todos los coches se conducen igual.** Elegir coche cambia el aspecto, no la conducción, para no tocar lo ya aprobado.
- **De lejos, cada rival es una sola pieza ligera.** A más de unos 45 m se dibuja con una versión de unos 2.000 triángulos y una única orden, para que seis coches no bajen el ritmo.
- **Equilibrio medido con el piloto automático** usando el carril contrario, en siete carreras de prueba por dificultad: gana cuatro en Normal y una en Difícil, casi siempre entre los primeros. La última palabra la tiene quien juega.

## Curvas a alta velocidad y frenar girando (0.7.1)

- **Más agarre al correr.** Entre 137 y 260 km/h el agarre lateral sube de 15 a 22 m/s², como si el aire apretara el coche contra el suelo. Con el agarre fijo, a fondo apenas quedaba volante. Las curvas cerradas quedan por debajo de esa velocidad y siguen pidiendo freno. Vale igual para los rivales.
- **Frenar en plena curva suelta la zaga.** El coche se cruza y se mete hacia dentro, sin freno de mano; si luego se da gas sin soltar el volante, el derrape sigue. Antes el freno cortaba cualquier derrape y el coche seguía recto. En recta hay que girar del todo y mantenerlo, para que esquivar frenando no lo cruce. Los rivales no usan esta técnica.
- **El volante del teclado responde un 30 % antes.**

## Acabado de imagen (0.8)

- **Menos puntos y ampliación con realce:** Alta dibuja al 90 % por lado (19 % menos de puntos), Media al 85 % y Baja al 80 %. En las capturas cuesta distinguirlas del 100 %. La resolución automática hace lo mismo: ya no cambia el tamaño del lienzo, que el navegador ampliaba borroso.
- **La prueba `?medir` engañaba** hasta la 0.7: en Alta y Media, si la imagen salía en menos de un refresco de pantalla, Three no volvía a dibujar la escena y solo se medía la composición. Los 4 ms de «mitad de resolución» son casi seguro ese fallo, así que no demuestran que todo dependa de los puntos. Ya se dibuja siempre la escena entera; hay que repetir la medida en el equipo real.
- **Las cuatro muestras por punto se quedan en Media, Alta y Ultra.** Sin ellas, con suavizado FXAA, farolas, palmeras y vallas lejanas se rompen. FXAA va solo en Baja y, sumado a las cuatro muestras, en Ultra.
- **Un solo paso final** en `src/nucleo/imagen.ts`: suavizado o realce, desenfoque, resplandor, rayos, revelado y grano. El resplandor es una pirámide desde la cuarta parte de tamaño, en vez de once pasadas desde la mitad.
- **Desenfoque según la distancia:** se estira lo cercano, según lo que el coche avanza en 1/200 de segundo; el horizonte y el coche propio quedan nítidos. Antes se estiraba por igual hacia los bordes.
- **Revelado por ambiente** (`REVELADO`): exposición, contraste, viveza y tinte de sombras y luces de costa, ciudad y bosque.
- **Ultra** añade penumbra en rincones y bajo los coches (GTAO a media resolución), sombras de 4096 puntos, más lecturas del desenfoque y suavizado doble. Pensada para una GTX 1060 o 1650, sin medir todavía.
- **Descartado:** suavizado temporal (TRAA/TAAU). Necesita saber de dónde viene cada punto, y Three no conoce la curva con la que la tarjeta dobla la carretera: dejaría estelas falsas.
- **Color compacto (RG11B10) solo donde cabe:** en WebGPU, con cuatro muestras, recortar las hojas exige guardar la opacidad, así que el dibujo principal sigue en 64 bits por punto.

## Costa, bosque y coches fotorrealistas (0.8)

- **La costa sale de fotografías:** cielo, sierras, laderas, acantilado, matorral y cortezas. Las palmeras son modelos propios fotografiados, porque no hay ninguna libre en Poly Haven ni ambientCG.
- **Los reflejos se calculan, no se leen** (`src/ambiente/entorno.ts`): cielo, horizonte, laderas o fachadas y cada farola en su sitio. Cuesta menos que el mapa de reflejos del motor y las luces recorren la chapa al avanzar. El brillo del sol está limitado: antes daba un destello blanco sobre el coche. Si cambia el cielo de un ambiente, hay que ajustar `AIRES`. Desde la 0.9, el cielo reflejado sale de la propia fotografía.
- **El asfalto pinta su propia luz:** charcos de farola, lámparas del túnel y sombras de árboles van en su material, sin láminas encima.
- **Techo de copas** (`src/decorado/manto.ts`): donde no llegan los árboles sueltos se ve más bosque, no tierra pelada ni abetos flotando.
- **Los rivales cercanos no se desenfocan** con la velocidad: se pasa a la etapa final dónde está cada uno.
- **Los materiales que se oscurecen en los túneles se marcan** con `conTunel` (`userData.tunel`) o tienen `roughness`.
- **Carga:** una textura hecha por programa no debe usar `filter` en cada trazo. La de sombras de árboles bloqueaba medio minuto; se desenfoca una vez al final.
- **Coste** respecto a la 0.7.1, por software y en WebGPU (Alta, 1000×467): costa −27 %, ciudad −24 %, bosque −17 %. Es un indicio, no una medida en una tarjeta real.
- **La tabla de `?medir` de la 0.8.0 no era fiable:** en el portátil, Baja (23,5 ms) salía más lenta que Alta con suavizado ligero al 85 % (16,9 ms). Esperaba a que acabara cada imagen antes de empezar la siguiente, así que sumaba procesador y tarjeta. Desde la 0.8.1 hay dos imágenes en vuelo, calentamiento y dos vueltas en orden inverso, con los dos resultados a la vista. No sacar conclusiones de tablas anteriores.
- **Medida real en el portátil (0.8.1, MX3xx, WebGPU):** Alta 11-14 ms, Media 11-13, Baja 8-10, Ultra 18-22. De ellos, 9-10 son del procesador. Llega a 60 sostenidos, pero jugando hay parones que marcan 6 imágenes/s.
- **Parones, 0.8.2.** Causa sin demostrar; en software no se reproducen (en ruta no se crea nada, y ningún sitio cuesta mucho más que otro). Corregido lo que sí está comprobado: `foto()` cargaba la misma imagen varias veces (534 → 450 MB, como la 0.7.1); un solo tirón bajaba la nitidez a dos tercios y rehacía la imagen unas seis veces; los túneles se dibujaban los últimos; los menús iban a 60 sin necesidad.
- **Registro de tirones** (`src/nucleo/tirones.ts`): en pausa y al acabar dice dónde, cuánto y si fue cálculo, cambio de nitidez o tarjeta. Si siguen saliendo como «tarjeta» al cambiar de paisaje, lo siguiente es comprimir las texturas (KTX2/BC7).
- **Parones, 0.8.3.** El registro del portátil los sitúa en 5,05-5,17 km: 35 imágenes seguidas de unos 100 ms, con 55-67 de cálculo (lo normal son 10). No es la memoria de vídeo ni ese sitio: 24 carreras simuladas sin un paso de física de más de 0,7 ms, y una carrera entera a tiempo real con sonido que no pasa de 5 ms de cálculo por imagen. El procesador va unas seis veces más lento durante unos segundos: calor, ahorro de energía u otro programa, sin confirmar. El registro dice ahora a qué velocidad iba.
- **Envíos a la tarjeta: de 1.340 a 279 por imagen** (dibujo, −15 a −26 % de procesador). La tabla con la forma de la carretera se enviaba entera por cada objeto; con `setGroup(renderGroup)` hay una sola. `src/nucleo/envios.ts` junta los datos sueltos de cada objeto: toca una función interna de Three, así que hay que repasarlo al actualizarlo.
- **La nitidez no baja si el freno es el procesador.** La física se estrena durante la carga: su primer paso costaba 75 ms en plena salida.
- **Pasado en una curva cerrada, el coche derrapa, 0.8.4.** La conducción no había cambiado desde la 0.7.1, pero a 250 km/h solo derrapaba y entraba si se frenaba: con gas, soltando gas o con freno de mano acababa en la valla en 7 u 8 de 8 curvas. Ahora girar suelta la zaga y las ruedas de lado frenan. Soltando gas o con freno de mano entra en 8 de 8; a fondo sin levantar se abre (4 de 8) y el puerto se hace más despacio que frenando. Frenar en curva, lo aprobado, da los mismos números. Los rivales no lo usan.
- **Parones, 0.8.4.** El registro del portátil da el procesador al 16 y al 39 % durante los tirones: es el portátil el que se frena. El juego lo empeoraba: con el procesador frenado a propósito, la física pasaba de 0,6 a 46-66 ms por imagen por querer recuperar el tiempo perdido. Ahora recupera 0,05 s como mucho y, por debajo de 20 imágenes por segundo, va a cámara lenta.
- **Modo fresco:** 30 imágenes por segundo a elección, la mitad de trabajo y de calor. La nitidez se ajusta entonces con el doble de tiempo por imagen.

## Coches y golpes (0.9)

- **Los coches parecían de plástico** porque no tenían sombra en juntas, tomas de aire ni pasos de rueda, y reflejaban un cielo liso. Ahora cada vértice lleva calculado cuánta luz le llega (`herramientas/deportivos/oclusion.mjs`) y la chapa refleja las nubes de verdad.
- **Pintura por capas** (`src/vehiculo/acabados.ts`): color, escamas metálicas y barniz. La luz del cielo se calcula ahí y la del motor se apaga con `aoNode`; la del sol sigue siendo la del motor.
- **El cielo reflejado** (`src/ambiente/cielo-reflejado.ts`) es la misma foto del fondo, doblada en un disco de 128 puntos: una sola imagen pequeña, sin costura, con copias borrosas para la luz ambiente. Solo se envía a la tarjeta al cambiar de paisaje.
- **Pilotos y faros con forma:** cada vértice sabe en qué punto de su lámpara está (`herramientas/deportivos/luces.mjs`), y con eso se dibujan la guía de luz, el fondo y el filo.
- **Llantas girando:** un disco con lo que tapan de media los radios de ese coche en cada anillo, medido por la misma herramienta en `src/datos/llantas.json`. A partir de 72 km/h los radios de verdad no se dibujan: cuatro órdenes menos por coche.
- **Orden de las herramientas:** `preparar-deportivo.mjs`, `oclusion.mjs` y `luces.mjs`. Si se cambia un coche hay que pasar las tres.
- **Los colores que cambian de un coche a otro van con `tinte`,** no con `tono`: así todos comparten programa en la tarjeta y la carga no crece.

## Conducción afinada (0.9)

- **Entrar pasado ya no es un frenazo invisible.** En la 0.8.4, sin tocar el freno, las ruedas de lado frenaban hasta 5,8 g; frenar a fondo son 2,4. Era lo «poco realista» que notó el propietario. Ahora el roce depende de lo cruzado y lo pasado que se va y queda en unos 2,2 g. Para no perder facilidad, las ruedas de delante muerden más cuanto más pasado.
- **Sin zona muerta.** Entre 130 y 144 km/h, con medio gas y el volante a tope en una curva cerrada, el coche se abría hasta 7,6 m sin agarrar ni derrapar. Pasaba desde la 0.7.1 y era parte del «sale recto». La zaga se suelta ahora con menos exceso.
- **El derrape no parpadea.** Si dos ruedas perdían apoyo un instante, se cortaba y volvía a empezar hasta ocho veces en una curva. Ese corte ayudaba, sin querer, a salir al dar gas; ahora es una regla: el derrape que viene de frenar o de entrar pasado acaba cuando el coche ya va a la velocidad de la curva, también si se toca el freno de mano para salvarla. Solo el que se busca con el freno de mano sin ir pasado sigue mientras haya gas y giro. Al principio bastaba cualquier toque de freno de mano para que siguiera, y al salir de la curva el coche cruzaba la carretera hasta la valla de enfrente.
- **La frenada total tiene tope** (`frenadaTotal`): en el arcén y en la tierra el roce se sumaba al del suelo y volvía a parecer un frenazo.
- **Gas a medias, sin escalones:** con gatillo o pedal, el coche pasa poco a poco de ir levantado a ir a fondo.
- **A fondo se muerde poco a propósito** (`mordidaPasado`): con más mordida se choca menos, pero en el puerto dejaría de convenir frenar. Entrando muy tarde y muy rápido, levantar o tirar del freno de mano salva algo menos que en la 0.8.4: es el precio de quitar el frenazo.
- **Lo que no cambia:** recta, curvas amplias, frenar en recta, freno de mano en recta y rivales. El piloto automático da los mismos números que en la 0.8.4.
- **Descartado:** freno de aire al levantar el pie. Apenas ayudaba a entrar en curva y quitaba valor al nitro.

## Rutas y escenarios (0.10)

- **Una ruta, una carretera entera** (`src/trazado/rutas.ts`): trazado, ambientes, posición del sol y lugares de medida. Se elige en el menú y la página se vuelve a cargar: así solo ocupan memoria las fotografías de esa ruta. Todo lo demás lee `VIA` y `RUTA`.
- **La costa no cambia.** Comparada imagen a imagen con la 0.9.0, la diferencia media no llega a 0,1 niveles de 255.
- **Los cambios de ambiente van dentro de túneles.** El terreno se hunde bajo la montaña (`hundido`): si no, por encima asomaría la nieve desde el desierto.
- **La vuelta acaba con el rumbo y la altura del principio.** Al no haber mar, los cielos y horizontes dan la vuelta entera y no hace falta limitar el giro.
- **El cañón es una pared con espalda:** en las curvas se ve por detrás. Con la meseta plana quedaba cortada en el aire.
- **Árboles nevados sin fotos nuevas:** la nieve se pone donde el relieve de la foto mira hacia arriba. Fuera de las manchas de bosque quedan laderas limpias.
- **La nieve no resbala.** Es solo aspecto: la conducción es la misma en todas las rutas.
- **La nevada** es una sola malla de 2400 copos que mueve la tarjeta gráfica. En los túneles no nieva.
- **Coste:** con el mismo coche y calidad Alta, dibujar la ruta nueva por software cuesta entre un 8 y un 35 % menos que la costa en los puntos medidos. Falta la medida en el portátil real.
- **Marcas por ruta:** las que había pasan a la costa.

## Ciudad y puerto (0.11)

- **`hay(zona)` en lugar de preguntar por la ruta:** cada parte del decorado se crea si la ruta pasa por ese ambiente. Costa y desierto no cambian.
- **El sol queda detrás, a la izquierda.** Así lo que se tiene delante está iluminado y no se corre a contraluz.
- **La sombra de los edificios se calcula** (`src/ambiente/sombra-calle.ts`): el mapa de sombras solo llega a unos metros del coche. Una tabla guarda la altura de la fachada cada 2 m y cada punto mira si el rayo del sol la salva. Por eso los edificios de día se repiten en cada vuelta: la tabla se hace una vez.
- **Ventanas con sombra propia:** la pendiente y la sombra de los huecos vienen ya calculadas en `fachada-*-relieve.webp` para esa posición del sol. Si se mueve el sol, hay que rehacerlas.
- **Lo muy largo se ancla por su extremo lejano** (barcos y mástiles): si no, desaparecería al rebasar su centro.
- **Contenedores:** una sola malla; el alfa de la foto dice qué parte se tiñe, y así el óxido y los rótulos no cambian de color.
- **Coste:** por software, la avenida cuesta parecido a la ciudad de noche; el muelle y el puente, menos que la costa. Falta la medida en el portátil real.
- **Reflejo corregido en todas las rutas:** el coche reflejaba la altura de cada lado en el contrario; en la costa, la ladera donde está el mar.

## Puerto de montaña (0.12)

- **El ancho de la carretera depende de la ruta** (`CARRETERA` en `src/datos/ajustes.ts`): física, pilotos, tráfico y dibujo leen las mismas medidas. La ruta se elige en `src/nucleo/eleccion.ts`, antes que nada, porque de ella dependen.
- **El decorado sigue pensado para la carretera ancha** y se acerca al colocarlo (`arrimar`). Así bosque, terreno y señales sirven para las dos.
- **Con un carril se adelanta por el centro.** El tráfico circula pegado a su borde: aunque se crucen dos camiones, en medio cabe un coche. Para los pilotos el centro es un carril más, algo incómodo: vuelven al suyo en cuanto pueden. Hay menos tráfico y va un 10 % más despacio.
- **El roce es más exigente** (0,6 m en vez de 1,25): por el centro se pasa a unos 0,7 m de todos sin arriesgar nada, y premiarlo alargaba la contrarreloj sin fin.
- **Un coche averiado en medio tapa los dos sitios de los pilotos:** en esta carretera también pueden pasar justo por sus lados.
- **La física no cambia:** el coche se conduce igual que en las demás rutas.
- **El monte cambia de lado:** en el bosque, a ratos sube por la derecha y a ratos por la izquierda.
- **Dos túneles a la vez:** entre los del viaducto se ve el siguiente antes de dejar atrás el anterior, y los dos tienen que estar a oscuras. Solo se calcula en rutas con más de dos túneles, y distan un número entero de lámparas.
- **Casas, leña y árboles no se pisan:** `src/decorado/parcelas.ts` dice qué sitios están ocupados. Una prueba comprueba que ninguna casa quede enterrada o en el aire.
- **Árboles sobre los túneles:** se apoyan en la malla de la montaña, no en el ruido que la genera; entre punto y punto no coinciden y flotaban.
- **Sin tirón cada 3 km, en todas las rutas:** cada fila de decorado renueva su punto de referencia en un metro distinto. Antes coincidían todas: el peor fotograma pasa de unos 10 a unos 5 ms de procesador.
- **Coste:** por software, el bosque de montaña cuesta como el de la costa, que es lo más caro del juego; la alta montaña, menos. Falta la medida en el portátil real.
