import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700-italic.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './interfaz/estilos.css';
import { pedirPista } from './audio/grabaciones';
import { prepararFisica } from './fisica/mundo';
import { buscar } from './interfaz/marcadores';
import { Juego } from './juego';
import { actualizar, VERSION } from './nucleo/version';
import { cargarTrafico } from './trafico/modelos';
import { cargarModelo } from './vehiculo/modelo-coche';

const AVISO = 'No se han podido iniciar los gráficos 3D. Usa Chrome o Edge actualizado y comprueba que la aceleración por hardware está activada en los ajustes del navegador.';

async function arrancar() {
  buscar('version').textContent = `Versión ${VERSION}`;
  if (await actualizar()) return;
  // Se va bajando mientras tanto; si falla, el juego funciona igual y lo reintenta al jugar.
  pedirPista().catch(() => undefined);
  // El cartel de los controles se dibuja con esta letra: hay que esperar a que cargue.
  await document.fonts.load('italic 700 50px "Barlow Condensed"').catch(() => undefined);
  const [modelo, trafico] = await Promise.all([cargarModelo(), cargarTrafico(), prepararFisica()]);
  const juego = new Juego(buscar('escena'), modelo, trafico);
  if (new URLSearchParams(location.search).has('prueba')) Object.assign(window, { juego });
  await juego.iniciar();
}

arrancar().catch((e: unknown) => {
  console.error(e);
  buscar('texto').textContent = AVISO;
  buscar('jugar').hidden = true;
});
