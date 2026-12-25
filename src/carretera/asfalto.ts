import * as THREE from 'three/webgpu';
import { Fn, float, luminance, mix, smoothstep, texture, transformNormalToView, uv, vec2, vec3 } from 'three/tsl';
import { alAire, charcoFarola, claroHojas, conTunel, GRAVA, hastaOjo, lugar, lustreSuelo, luzTunel, TONO_FAROLA } from '../ambiente/entorno';
import { CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { reflejosCalle } from '../decorado/calle';
import { foto } from '../nucleo/fotos';
import { hay } from '../trazado/rutas';
import colorUrl from '../recursos/decorado/asfalto.webp?url';
import datosUrl from '../recursos/decorado/asfalto-datos.webp?url';
import estrechoUrl from '../recursos/decorado/asfalto-estrecho.webp?url';
import estrechoDatos from '../recursos/decorado/asfalto-estrecho-datos.webp?url';
import granoUrl from '../recursos/decorado/asfalto-grano.webp?url';

/** Periodo del dibujo del asfalto: la carretera se desplaza y vuelve a empezar sin que se note. */
export const TRAMO = 48;
/** Hasta dónde llega el firme a cada lado, con el arcén de grava: justo bajo el quitamiedos. */
export const MEDIO_FIRME = CARRETERA.valla;

/** Calzada y arcén, de `largo` metros. `humedad`: de 0, seco, a 1, la calle mojada de la ciudad. `nieve`: la que se mete en la calzada desde los bordes. */
export function materialFirme(largo: number, humedad: THREE.Node<'float'>, nieve?: THREE.Node<'float'>): THREE.Material {
  const repetida = (url: string, ancho: number, porTramo: number, nitidez: number, color = false) => {
    const t = foto(url, { color, repetir: true, nitidez, propia: true });
    t.repeat.set(ancho, (largo / TRAMO) * porTramo);
    return t;
  };
  const pintado = texture(repetida(UN_CARRIL ? estrechoUrl : colorUrl, 1, 1, 8, true)).rgb;
  // A pleno día el asfalto viejo se ve gris, no negro. La pintura se queda como está.
  const viejo = hay('centro') ? 1.55 : hay('pinar') ? 1.4 : 1;
  const color = viejo > 1 ? pintado.mul(mix(viejo, 1, smoothstep(0.08, 0.3, luminance(pintado)))) : pintado;
  // Rojo: cuánta grava hay encima. Verde: brillo de roderas, brea y aceite.
  const datos = texture(repetida(UN_CARRIL ? estrechoDatos : datosUrl, 1, 1, 4));
  const grano = texture(repetida(granoUrl, UN_CARRIL ? 5 : 8, 16, 6)).rgb.toVar();
  const claro = claroHojas().toVar();
  const seco = datos.r.oneMinus();
  const mojado = humedad.mul(seco).mul(alAire).toVar();
  const limpio = color.mul(grano.b.mul(1.5).add(0.75)).mul(mix(vec3(1), GRAVA.mul(1.5), datos.r)).mul(mojado.mul(-0.38).add(1)).toVar();
  // Más hacia el arcén y donde el grano es hondo; en las rodadas, que van pulidas, no aguanta.
  const ventisca = nieve ? texture(repetida(granoUrl, 1, 1, 1), uv().mul(vec2(1.4, largo / TRAMO))).b.sub(0.5) : float(0);
  const cuajada = nieve ? smoothstep(0.42, 0.72, smoothstep(5, 12.6, lugar.x.abs()).mul(0.72).add(ventisca.mul(0.9)).add(grano.b.mul(0.3)).sub(datos.g.mul(0.3)).add(datos.r.mul(0.5))).mul(nieve).mul(alAire).toVar() : null;
  const base = cuajada ? mix(limpio, vec3(0.72, 0.77, 0.84).mul(grano.b.mul(0.3).add(0.85)), cuajada).toVar() : limpio;

  const m = conTunel(new THREE.MeshPhongNodeMaterial());
  m.colorNode = base.mul(claro.mul(0.74).add(0.26));
  const relieve = grano.rg.sub(0.5);
  m.normalNode = transformNormalToView(vec3(relieve.x.mul(0.9), 1, relieve.y.mul(-0.9)).normalize());
  // El sol: un velo ancho y suave, roto por el grano, y no una franja de espejo.
  m.specularNode = vec3(datos.g.mul(0.36).mul(claro)).mul(grano.b.mul(1.4).add(0.3));
  m.shininessNode = datos.g.mul(26).add(6);

  m.emissiveNode = Fn(() => {
    const vista = hastaOjo.negate().toVar();
    const rasante = vista.y.abs().oneMinus().pow(6).toVar();
    // De lado, el asfalto devuelve el cielo; mojado, también las farolas en largas estelas.
    const cielo = lustreSuelo(vec3(vista.x.add(relieve.x.mul(0.05)), vista.y.negate().add(relieve.y.abs().mul(0.03)), vista.z), mojado);
    const lustre = (cuajada ? cuajada.oneMinus() : float(1)).mul(datos.g.mul(mojado.mul(0.9).add(0.42)).mul(rasante.mul(0.62).add(mojado.mul(0.07))));
    const farola = base.mul(TONO_FAROLA).mul(charcoFarola).mul(4.2);
    const luz = cielo.mul(lustre).mul(alAire).mul(claro).add(farola).add(base.mul(luzTunel()).mul(1.15));
    return !hay('ciudad') ? luz : luz
      .add(reflejosCalle(humedad, datos.g.mul(1.7).add(0.15)).mul(float(seco)).mul(alAire));
  })();
  return m;
}
