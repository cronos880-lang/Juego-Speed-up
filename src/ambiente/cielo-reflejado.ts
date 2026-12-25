import * as THREE from 'three/webgpu';
import { float, texture, uniform, vec2, vec3 } from 'three/tsl';
import { foto } from '../nucleo/fotos';
import { lienzo } from '../nucleo/geometria';
import { RUTA, ZONAS } from '../trazado/rutas';
import type { Pesos, Zona } from './zonas';
import cieloBosque from '../recursos/decorado/cielo-bosque.webp?url';
import cieloCiudad from '../recursos/decorado/cielo-ciudad.webp?url';
import cieloCosta from '../recursos/decorado/cielo-costa.webp?url';
import cieloDia from '../recursos/decorado/cielo-dia.webp?url';
import cieloDesierto from '../recursos/decorado/cielo-desierto.webp?url';
import cieloNieve from '../recursos/decorado/cielo-nieve.webp?url';

/**
 * El cielo de verdad, visto en la chapa de los coches. Las fotografías se doblan en un disco (el cenit en el
 * centro y el horizonte en el borde), que se lee sin calcular ángulos y no tiene costura. Se guarda una sola imagen
 * pequeña, ya mezclada, con copias cada vez más borrosas para los reflejos mates y la luz ambiente.
 */
const N = 128;
/** `gris`: cuánto color se le quita. El azul de la ciudad teñiría los coches enteros. */
const FOTOS: Record<Zona, { url: string; brillo: number; gris: number }> = {
  costa: { url: cieloCosta, brillo: 1.35, gris: 0 }, ciudad: { url: cieloCiudad, brillo: 1.4, gris: 0.6 }, bosque: { url: cieloBosque, brillo: 1.15, gris: 0.1 },
  desierto: { url: cieloDesierto, brillo: 0.8, gris: 0.35 }, nieve: { url: cieloNieve, brillo: 0.9, gris: 0.5 },
  centro: { url: cieloDia, brillo: 1, gris: 0.3 }, puerto: { url: cieloDia, brillo: 1, gris: 0.3 },
  pinar: { url: cieloDia, brillo: 0.95, gris: 0.35 }, alta: { url: cieloDia, brillo: 1, gris: 0.25 },
};
/** Grados a la izquierda del frente en los que está el sol; en las fotos queda a un cuarto del ancho. */
const SOL = RUTA.sol.giro;
/** Grados que abarca cada foto, del cenit a un poco bajo el horizonte. */
const ALTO = 96;
const ANCHO_FOTO = 512;
const ALTO_FOTO = 136;

const datos = new Uint8Array(N * N * 4).fill(255);
const imagen = new THREE.DataTexture(datos, N, N);
imagen.colorSpace = THREE.SRGBColorSpace;
imagen.generateMipmaps = true;
imagen.minFilter = THREE.LinearMipmapLinearFilter;
imagen.magFilter = THREE.LinearFilter;
const giro = uniform(new THREE.Vector2(1, 0));
const brillo = uniform(1);
const discos = {} as Record<Zona, Uint8Array>;
let puesta = '';

/** Dobla las fotografías en discos. Hay que llamarla cuando ya han llegado. */
export function prepararCieloReflejado() {
  for (const zona of ZONAS) {
    const { url, gris } = FOTOS[zona];
    const ctx = lienzo(ANCHO_FOTO, ALTO_FOTO);
    ctx.drawImage(foto(url, { reducidas: false }).image as HTMLImageElement, 0, 0, ANCHO_FOTO, ALTO_FOTO);
    const f = ctx.getImageData(0, 0, ANCHO_FOTO, ALTO_FOTO).data;
    const disco = discos[zona] = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const [x, z] = [((i + 0.5) / N) * 2 - 1, ((j + 0.5) / N) * 2 - 1];
      // Fuera del disco se repite el horizonte, para que las copias borrosas no cojan un borde negro.
      const r = Math.min(Math.hypot(x, z), 1);
      const altura = 90 - (2 * Math.atan(r) * 180) / Math.PI;
      const u = 0.25 + ((Math.atan2(x, -z) * 180) / Math.PI + SOL) / 360;
      const [a, b] = [(((u % 1) + 1) % 1) * ANCHO_FOTO, ((90 - altura) / ALTO) * ALTO_FOTO];
      const k = (Math.min(Math.floor(b), ALTO_FOTO - 1) * ANCHO_FOTO + (Math.floor(a) % ANCHO_FOTO)) * 4;
      const luz = f[k]! * 0.25 + f[k + 1]! * 0.6 + f[k + 2]! * 0.15;
      for (let c = 0; c < 3; c++) disco[(j * N + i) * 4 + c] = f[k + c]! * (1 - gris) + luz * gris;
    }
  }
  puesta = '';
}

/** Mezcla los cielos que tocan y los gira con la carretera. */
export function actualizarCieloReflejado(p: Pesos, rumbo: number) {
  giro.value.set(Math.cos(rumbo), Math.sin(rumbo));
  // En los cambios de ambiente basta con una docena de pasos: cada uno obliga a enviar la imagen a la tarjeta.
  const zonas = ZONAS.map((z) => [z, Math.round(p[z] * 12) / 12] as const).filter(([, w]) => w > 0);
  brillo.value = zonas.reduce((t, [z, w]) => t + FOTOS[z].brillo * w, 0);
  const clave = zonas.join();
  if (clave === puesta || !discos[RUTA.inicial]) return;
  puesta = clave;
  datos.fill(0);
  for (const [z, w] of zonas) for (let i = 0, d = discos[z]; i < d.length; i++) datos[i]! += d[i]! * w;
  imagen.needsUpdate = true;
}

/** Color del cielo en la dirección `d`. `nivel`: de 0, nítido, a 6, un solo tono para medio cielo. */
export function cieloFoto(d: THREE.Node<'vec3'>, nivel: number): THREE.Node<'vec3'> {
  const e = d.xz.div(d.y.abs().add(1));
  const p = vec2(e.x.mul(giro.x).sub(e.y.mul(giro.y)), e.x.mul(giro.y).add(e.y.mul(giro.x)));
  return vec3(texture(imagen, p.mul(0.5).add(0.5)).level(float(nivel)).rgb).mul(brillo);
}
