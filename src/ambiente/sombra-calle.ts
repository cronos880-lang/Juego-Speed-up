import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { recto, rumboAqui } from '../trazado/doblar';
import { VIA } from '../trazado/rutas';

/**
 * Sombra de los edificios sobre la calle, a pleno día. El mapa de sombras solo cubre unos metros alrededor del coche;
 * esta se calcula: se sigue el rayo del sol desde cada punto hasta el plano de las fachadas y se mira en una tabla qué
 * altura tiene el edificio que hay allí. En los cruces, donde no hay ninguno, el sol pasa entre las casas.
 */
/** Metros de calle que ocupa cada casilla de la tabla. */
const PASO = 2;
const N = Math.ceil(VIA.largo / PASO);
/** Altura que cabe en la tabla, en metros. */
const TOPE = 127.5;
/** Distancia del eje al plano que da la sombra. */
const PLANO = 17.6;

const datos = new Uint8Array(N * 4);
const tabla = new THREE.DataTexture(datos, N, 1);
tabla.wrapS = THREE.RepeatWrapping;
tabla.minFilter = tabla.magFilter = THREE.LinearFilter;

/** Hacia el sol, visto desde el coche. */
const sol = uniform(new THREE.Vector3(-1, 1, 0));
const recorrido = uniform(0);
/** Color e intensidad del sol en este momento. */
export const fuerzaSolar = uniform(new THREE.Color());

/** Anota la altura de lo que da sombra a cada lado (-1, izquierda; 1, derecha) en cada metro de la vuelta. */
export function anotarAlturas(altura: (lado: -1 | 1, s: number) => number) {
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * PASO;
    datos[i * 4] = Math.min(altura(-1, s) / TOPE, 1) * 255;
    datos[i * 4 + 1] = Math.min(altura(1, s) / TOPE, 1) * 255;
  }
  tabla.needsUpdate = true;
}

export const orientarSombras = (direccion: THREE.Vector3) => { sol.value.copy(direccion).normalize(); };
export const situarSombras = (s: number) => { recorrido.value = ((s % VIA.largo) + VIA.largo) % VIA.largo; };

/** De 0, en sombra, a 1, al sol. */
const alSol = Fn(() => {
  const luz = float(1).toVar();
  // Cada tramo de calle mira a un lado: el sol se gira con ella, o las sombras se moverían al tomar una curva.
  const giro = float(rumboAqui).toVar();
  const [c, n] = [giro.cos().toVar(), giro.sin().toVar()];
  const hacia = vec3(sol.x.mul(c).add(sol.z.mul(n)), sol.y, sol.z.mul(c).sub(sol.x.mul(n))).toVar();
  const lado = hacia.x.sign();
  const p = recto as unknown as THREE.Node<'vec3'>;
  const t = lado.mul(PLANO).sub(p.x).div(hacia.x.abs().max(0.02).mul(lado)).toVar();
  If(t.greaterThan(0.05), () => {
    const y = p.y.add(hacia.y.mul(t));
    const s = recorrido.sub(p.z.add(hacia.z.mul(t)));
    const alturas = texture(tabla, vec2(s.div(N * PASO), 0.5)).level(float(0)).rg;
    const alto = mix(alturas.x, alturas.y, lado.step(0)).mul(TOPE);
    // El borde se difumina con la distancia, como en la calle de verdad.
    const borde = t.mul(0.012).add(0.08);
    luz.assign(smoothstep(borde.negate(), borde, y.sub(alto)));
  });
  return luz;
})();
export const colorSolar = fuerzaSolar.mul(alSol);
