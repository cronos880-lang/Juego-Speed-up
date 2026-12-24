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
import { cargarModelos } from './vehiculo/modelo-coche';
import { cargar } from './nucleo/memoria';

const AVISO = 'No se han podido iniciar los gráficos 3D. Usa Chrome o Edge actualizado y comprueba que la aceleración por hardware está activada en los ajustes del navegador.';

async function arrancar() {
  buscar('version').textContent = `Versión ${VERSION}`;
  if (await actualizar()) return;
  const datos = cargar();
  // Se va bajando mientras tanto; si falla, el juego funciona igual y lo reintenta al jugar.
  for (const p of ['efectos', datos.motor] as const) pedirPista(p).catch(() => undefined);
  // El cartel de los controles se dibuja con esta letra: hay que esperar a que cargue.
  await document.fonts.load('italic 700 50px "Barlow Condensed"').catch(() => undefined);
  const [modelos, trafico] = await Promise.all([cargarModelos(), cargarTrafico(), prepararFisica()]);
  const juego = new Juego(buscar('escena'), modelos, trafico, datos);
  if (new URLSearchParams(location.search).has('prueba')) Object.assign(window, { juego });
  await juego.iniciar();
  if (new URLSearchParams(location.search).has('medir')) {
    buscar('jugar').hidden = true;
    const texto = buscar('texto');
    texto.style.cssText = 'white-space:pre-line;font-size:17px;max-width:none';
    texto.textContent = await juego.medir((t) => { texto.textContent = t; });
  }
}

arrancar().catch((e: unknown) => {
  console.error(e);
  buscar('texto').textContent = AVISO;
  buscar('jugar').hidden = true;
});
