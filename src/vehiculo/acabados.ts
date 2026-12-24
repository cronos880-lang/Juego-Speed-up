import * as THREE from 'three/webgpu';
import { attribute, float, fwidth, length, max, mix, normalWorld, reflect, smoothstep, uniform, vec3 } from 'three/tsl';
import { TONO_FAROLA, charcoFarola, cieloBorroso, claroHojas, conTunel, destelloSol, hastaOjo, lugar, luzAmbiente, luzReflejada, luzTunel } from '../ambiente/entorno';

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;

export const tono = (c: number): V3 => { const { r, g, b } = new THREE.Color(c); return vec3(r, g, b); };

/** Lo mismo, para los colores que cambian de un coche a otro: así todos comparten el mismo programa en la tarjeta. */
export const tinte = (c: number): V3 => { const { r, g, b } = new THREE.Color(c); return uniform(new THREE.Vector3(r, g, b)); };

/**
 * Cada vértice de los coches trae calculado cuánta luz le llega: la que dejan pasar los rincones (rojo), la del cielo
 * (verde; los bajos y los pasos de rueda quedan a oscuras) y si está en una junta entre piezas (azul).
 */
const marcas = attribute<'vec3'>('color', 'vec3');
/** En las tulipas, el verde y el azul dicen en qué punto de su lámpara está cada vértice, de un borde a otro. */
const enLampara = marcas.yz.mul(2).sub(1);

interface Acabado {
  color: V3;
  /** Parte metálica: escamas de la pintura o metal macizo, de 0 a 1. */
  metal?: number;
  /** Capa de barniz de encima, de 0 a 1. */
  barniz?: number;
  /** De 0, espejo, a 1, mate. */
  borroso?: number;
  luz?: V3;
  lados?: THREE.Side;
  /** Luz que llega a cada punto; si no se dice, la que traen los vértices. */
  rincon?: F;
  cielo?: F;
}

/**
 * Chapa, metal, plástico y goma de los coches. De dentro afuera: el color, iluminado por el cielo que tiene delante;
 * las escamas metálicas, que reflejan ese cielo borroso y teñido; y el barniz, un espejo débil de frente y fuerte de lado.
 */
export function acabadoCoche({ color, metal = 0, barniz = 1, borroso = 0, luz, lados = THREE.FrontSide, rincon = marcas.x.mul(marcas.z.mul(0.85).oneMinus()), cielo = marcas.y }: Acabado): THREE.MeshPhongNodeMaterial {
  const m = conTunel(new THREE.MeshPhongNodeMaterial({ side: lados }));
  const n = normalWorld;
  const hueco = rincon.toVar();
  const claro = claroHojas().toVar();
  const frente = n.dot(hastaOjo).clamp(0, 1).toVar();
  const espejo = reflect(hastaOjo.negate(), n).toVar();
  // De lado, el color se apaga y manda el reflejo; en las metalizadas, mucho más. Es lo que da fondo a la pintura.
  const base = color.mul(mix(float(1), frente.mul(0.9).add(0.25), 0.4 + metal * 0.6)).toVar();
  const mate = (1 - metal * 0.75) * (barniz > 0 ? 0.88 : 1);

  // La luz del sol la pone el motor; la del cielo se calcula aquí, así que la suya se apaga.
  m.aoNode = float(0);
  m.colorNode = base.mul(mate).mul(hueco).mul(claro.mul(0.75).add(0.25));
  m.specularNode = color.mul(metal * 0.6).add(0.015).mul(hueco).mul(claro);
  m.shininessNode = float(borroso > 0.4 ? 8 : 22);

  const penumbra = hueco.mul(cielo.mul(0.85).add(0.15)).mul(claro.mul(0.35).add(0.65)).toVar();
  // Las farolas y las lámparas de los túneles pasan por encima, una detrás de otra.
  const lamparas = TONO_FAROLA.mul(charcoFarola).mul(0.8).add(luzTunel().mul(0.5)).mul(n.y.mul(0.5).add(0.55));
  const ambiente = luzAmbiente(n).add(lamparas);
  let total: V3 = base.mul(ambiente).mul(mate).mul(penumbra);
  // Un cielo de verdad es mucho más vivo de lo que cabe en una foto: se le devuelve el contraste, y así la chapa brilla sin lavarse.
  const reflejo = metal > 0.9 || barniz > 0 ? luzReflejada(espejo, lugar, borroso).toVar() : vec3(0);
  // En los filos, donde la chapa gira más deprisa que los puntos de la pantalla, el brillo se apaga: si no, chispea.
  const filo = smoothstep(0.06, 0.45, length(fwidth(n))).oneMinus().mul(0.92).add(0.08);
  const nitido = reflejo.mul(max(reflejo.r, reflejo.g).mul(2.2).add(0.25).min(1.5)).mul(filo).toVar();
  if (metal > 0) {
    // Bajo el horizonte lo que se refleja es el asfalto.
    const suave = metal > 0.9 ? nitido : cieloBorroso(espejo, 2.6).mul(smoothstep(-0.3, 0.25, espejo.y).mul(0.95).add(0.05)).mul(1.5);
    total = total.add(suave.mul(base).mul(metal).mul(penumbra));
  }
  if (barniz > 0) {
    const fresnel = frente.oneMinus().pow(5).mul(0.6).add(0.13);
    const brillo = borroso < 0.1 ? nitido.add(destelloSol(espejo).mul(claro).mul(filo)) : nitido;
    total = total.add(brillo.mul(fresnel).mul(barniz).mul(smoothstep(0.05, 0.85, penumbra)));
  }
  m.emissiveNode = luz ? total.add(luz) : total;
  return m;
}

/** Distancia al centro de la lámpara, de 0 a 1 en el borde: redonda en las redondas y casi rectangular en las alargadas. */
const alBorde = (): F => enLampara.x.abs().pow(3).add(enLampara.y.abs().pow(3)).pow(1 / 3);

/**
 * Piloto de verdad: tulipa granate y brillante, el fondo encendido a medias y una guía de luz que dibuja su contorno.
 * Con `fuerza` alta (al frenar) se enciende entero.
 */
export function pilotoTrasero(color: number, fuerza: F): THREE.Material {
  const c = tono(color);
  const r = alBorde().toVar();
  const frente = normalWorld.dot(hastaOjo).clamp(0, 1);
  const guia = r.sub(0.66).div(0.12).pow(2).negate().exp();
  const dentro = smoothstep(1, 0.86, r);
  // En el filo la guía quema: vira de rojo a naranja, como en una foto.
  const luz = c.mul(guia.mul(1.5).add(0.1).add(smoothstep(0.62, 0, r).mul(0.22))).add(vec3(0.5, 0.12, 0.05).mul(guia.pow(3)).mul(0.5)).mul(dentro).mul(frente.mul(0.6).add(0.4));
  return acabadoCoche({ color: c.mul(0.12), barniz: 1, luz: luz.mul(fuerza), rincon: marcas.x, cielo: float(1) });
}

/** Faro: un foco vivo en el centro y, alrededor, el reflector cromado detrás del plástico. */
export function faro(color: number, fuerza: number, foco: boolean): THREE.Material {
  const r = alBorde().toVar();
  const luz = foco ? smoothstep(0.62, 0.3, r).add(r.sub(0.8).div(0.07).pow(2).negate().exp().mul(0.35)).add(0.06) : smoothstep(1.05, 0.7, r).mul(0.85).add(0.15);
  return acabadoCoche({ color: vec3(0.35, 0.37, 0.4), metal: 0.8, barniz: 1, luz: tono(color).mul(luz).mul(fuerza), rincon: marcas.x, cielo: float(1) });
}
