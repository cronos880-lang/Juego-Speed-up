import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hay, RUTA, ZONAS } from '../trazado/rutas';
import { colorSolar, fuerzaSolar, orientarSombras } from './sombra-calle';
import { pesos, type Pesos, type Zona } from './zonas';
import { mancha } from '../nucleo/geometria';
import { foto } from '../nucleo/fotos';
import cieloBosque from '../recursos/decorado/cielo-bosque.webp?url';
import cieloCiudad from '../recursos/decorado/cielo-ciudad.webp?url';
import cieloCosta from '../recursos/decorado/cielo-costa.webp?url';
import cieloDia from '../recursos/decorado/cielo-dia.webp?url';
import cieloDesierto from '../recursos/decorado/cielo-desierto.webp?url';
import cieloNieve from '../recursos/decorado/cielo-nieve.webp?url';
import horizonteBosque from '../recursos/decorado/horizonte-bosque.webp?url';
import horizonteCentro from '../recursos/decorado/horizonte-centro.webp?url';
import horizontePuerto from '../recursos/decorado/horizonte-puerto.webp?url';
import horizonteSierra from '../recursos/decorado/horizonte-sierra.webp?url';
import reflejoDia from '../recursos/decorado/reflejo-dia.webp?url';
import horizonteCiudad from '../recursos/decorado/horizonte-ciudad.webp?url';
import horizonteCosta from '../recursos/decorado/horizonte-costa.webp?url';
import horizonteDesierto from '../recursos/decorado/horizonte-desierto.webp?url';
import horizonteNieve from '../recursos/decorado/horizonte-nieve.webp?url';
import reflejoCosta from '../recursos/decorado/reflejo-costa.webp?url';
import reflejoDesierto from '../recursos/decorado/reflejo-desierto.webp?url';

interface Aire {
  niebla: number; cerca: number; lejos: number; brilloCielo: number; sol: number; fuerza: number; alto: number; bajo: number; relleno: number; reflejos: number;
  /** Cuánto se ven las sombras y el disco del sol. */
  sombra: number; disco: number;
}
/** Luz, cielo y niebla de cada ambiente. */
const AIRE: Record<Zona, Aire> = {
  costa: { niebla: 0xb98463, cerca: 70, lejos: 900, brilloCielo: 1.35, sol: 0xffc48c, fuerza: 3.4, alto: 0xa9adc8, bajo: 0x7a6250, relleno: 1.15, reflejos: 0.75, sombra: 1, disco: 1 },
  // Hora azul: el sol ya no llega a la calle y mandan farolas y escaparates.
  ciudad: { niebla: 0x47516a, cerca: 60, lejos: 640, brilloCielo: 1, sol: 0xa8b4dc, fuerza: 0.4, alto: 0xa3b2cc, bajo: 0xa88456, relleno: 2.3, reflejos: 0.3, sombra: 0, disco: 0 },
  // Tarde de montaña: sol bajo entre los árboles y bruma clara.
  bosque: { niebla: 0xb0a496, cerca: 35, lejos: 520, brilloCielo: 1.15, sol: 0xffd6a0, fuerza: 3.8, alto: 0xbccbdc, bajo: 0x6b6444, relleno: 1.35, reflejos: 0.5, sombra: 1, disco: 0.55 },
  // Pleno día: sol blanco y fuerte, sombras azules y la tierra roja devolviendo luz.
  desierto: { niebla: 0xc9c4c0, cerca: 90, lejos: 960, brilloCielo: 1.12, sol: 0xfff0da, fuerza: 4.3, alto: 0xb4ccf2, bajo: 0xb4845e, relleno: 1.35, reflejos: 0.7, sombra: 1, disco: 0 },
  // Cielo cubierto: la luz llega de todas partes, también de la nieve.
  nieve: { niebla: 0xc3cbd6, cerca: 40, lejos: 780, brilloCielo: 1.25, sol: 0xfff3e2, fuerza: 1.7, alto: 0xcfdcf0, bajo: 0xa9b6c8, relleno: 1.9, reflejos: 0.7, sombra: 0.8, disco: 0 },
  // Mañana despejada: sol blanco, sombras azules entre los edificios y bruma de mar a lo lejos.
  centro: { niebla: 0xbbcce1, cerca: 80, lejos: 900, brilloCielo: 1.12, sol: 0xfff1dc, fuerza: 5.2, alto: 0xc0d2f0, bajo: 0xa09a94, relleno: 2.5, reflejos: 0.75, sombra: 1, disco: 0 },
  puerto: { niebla: 0xbbcce1, cerca: 90, lejos: 1020, brilloCielo: 1.12, sol: 0xfff1dc, fuerza: 4.8, alto: 0xb8cdf0, bajo: 0x8f8d8c, relleno: 1.75, reflejos: 0.8, sombra: 1, disco: 0 },
  // La misma mañana, monte arriba: el bosque da sombra y guarda bruma azul; en lo alto el aire es limpio.
  pinar: { niebla: 0x9fb3c4, cerca: 45, lejos: 640, brilloCielo: 1.12, sol: 0xfff0d6, fuerza: 4.6, alto: 0xb4c8e8, bajo: 0x646c48, relleno: 1.5, reflejos: 0.6, sombra: 1, disco: 0 },
  alta: { niebla: 0xb2c4dc, cerca: 90, lejos: 1150, brilloCielo: 1.12, sol: 0xfff2de, fuerza: 4.8, alto: 0xb4ccf4, bajo: 0x8a8c70, relleno: 1.5, reflejos: 0.75, sombra: 1, disco: 0 },
};
const SOL = RUTA.sol;
/** Foto del cielo de cada ambiente y banda del horizonte: distancia, altura y grados que abarca. `pronto`: se va antes que lo demás. */
const FONDOS: Record<Zona, { cielo: string; banda: string; radio: number; alto: number; grados?: number; pronto?: boolean }> = {
  costa: { cielo: cieloCosta, banda: horizonteCosta, radio: 960, alto: 250, grados: 190 },
  ciudad: { cielo: cieloCiudad, banda: horizonteCiudad, radio: 960, alto: 260 },
  // El horizonte del bosque se va antes de que aparezca el mar.
  bosque: { cielo: cieloBosque, banda: horizonteBosque, radio: 950, alto: 250, pronto: true },
  desierto: { cielo: cieloDesierto, banda: horizonteDesierto, radio: 960, alto: 260 },
  nieve: { cielo: cieloNieve, banda: horizonteNieve, radio: 950, alto: 387 },
  centro: { cielo: cieloDia, banda: horizonteCentro, radio: 960, alto: 250 },
  puerto: { cielo: cieloDia, banda: horizontePuerto, radio: 950, alto: 250 },
  pinar: { cielo: cieloDia, banda: horizonteSierra, radio: 950, alto: 387 },
  alta: { cielo: cieloDia, banda: horizonteSierra, radio: 950, alto: 387 },
};

/** Hacia dónde está el sol en el cielo, con la carretera mirando a su rumbo inicial. */
export const DIRECCION_SOL = new THREE.Vector3(
  -Math.sin(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
  Math.sin(THREE.MathUtils.degToRad(SOL.altura)),
  -Math.cos(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
);

/** De dónde viene la luz, con la carretera mirando a su rumbo inicial. Más alta que un sol bajo, para que las sombras no sean interminables. */
const LUZ = RUTA.luz
  ? new THREE.Vector3().setFromSphericalCoords(82, THREE.MathUtils.degToRad(90 - RUTA.luz.altura), THREE.MathUtils.degToRad(180 + RUTA.luz.giro))
  : new THREE.Vector3(-14, 20, -26).multiplyScalar(2.5);

/** Horizonte fotografiado, en una banda alrededor: edificios lejanos o laderas de abetos. */
function horizonte(radio: number, alto: number, url: string, giro = Math.PI * 2, falda = 0): THREE.Mesh {
  const banda = (h: number) => new THREE.CylinderGeometry(radio, radio, h, 64, 1, true, Math.PI, giro).scale(-1, 1, 1);
  let g: THREE.BufferGeometry = banda(alto);
  if (falda) {
    // El color del pie de la foto sigue hacia abajo: en las cuestas, entre el terreno y ella asomaba el cielo.
    const f = banda(falda).translate(0, -(alto + falda) / 2, 0);
    const t = f.getAttribute('uv');
    for (let i = 0; i < t.count; i++) t.setY(i, 0.02);
    g = mergeGeometries([g, f])!;
  }
  // Sin llegar al canto: ahí la foto, que se repite, mezclaría su última fila con la primera y dibujaría una raya en el cielo.
  const v = g.getAttribute('uv');
  for (let i = 0; i < v.count; i++) v.setY(i, Math.min(v.getY(i), 0.985));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: foto(url, { repetir: giro > 6 }), transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  m.position.y = alto / 2 - 45;
  m.renderOrder = -1;
  return m;
}

/** Cielo fotografiado, de lo más alto a 6 grados bajo el horizonte. En la foto el sol está justo al frente. */
function cieloReal(url: string, base = false): THREE.Mesh {
  const g = new THREE.SphereGeometry(1880, 64, 32, 0, Math.PI * 2, 0, (96 / 180) * Math.PI).scale(1, 1, -1);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: foto(url, { reducidas: false }), transparent: !base, side: THREE.DoubleSide, forceSinglePass: true, fog: false, depthWrite: false }));
  m.rotation.y = THREE.MathUtils.degToRad(SOL.giro);
  // El del principio de la ruta es opaco y va al final de lo opaco: donde ya hay algo delante no se vuelve a pintar.
  m.renderOrder = base ? 5 : -2.5;
  m.frustumCulled = false;
  return m;
}

export class Atardecer {
  readonly sol: THREE.DirectionalLight;
  /** Hacia dónde queda el sol ahora, según el rumbo de la carretera. */
  readonly direccionSol = DIRECCION_SOL.clone();
  private readonly lejano = new THREE.Group();
  private readonly boveda: THREE.MeshBasicMaterial;
  private readonly cieloBase: THREE.Mesh;
  private readonly disco: THREE.Mesh;
  private readonly discoSol: THREE.MeshBasicMaterial;
  private readonly cielo: THREE.HemisphereLight;
  private readonly niebla: THREE.Fog;
  private readonly fondos: { malla: THREE.Mesh; zona: Zona; pronto?: boolean | undefined }[];
  private readonly parcial = new THREE.Color();
  private readonly eje = new THREE.Vector3(0, 1, 0);

  constructor(private readonly escena: THREE.Scene) {
    this.cieloBase = cieloReal(FONDOS[RUTA.inicial].cielo, true);
    this.boveda = this.cieloBase.material as THREE.MeshBasicMaterial;
    this.lejano.add(this.cieloBase);
    // El disco del sol, más intenso de lo que cabe en una imagen normal.
    this.discoSol = new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,238,200,1)', 'rgba(255,190,110,0)', 0.17), color: new THREE.Color(2.4, 2.2, 1.8),
      transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false,
    });
    const disco = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), this.discoSol);
    disco.position.copy(DIRECCION_SOL).multiplyScalar(1800);
    disco.lookAt(0, 0, 0);
    disco.renderOrder = -2;
    this.disco = disco;
    this.lejano.add(disco);
    // Los reflejos usan una copia pequeña: con la grande gastaban demasiada memoria gráfica.
    const reflejo = foto(RUTA.inicial === 'desierto' ? reflejoDesierto : RUTA.sol.altura === 48 ? reflejoDia : reflejoCosta, { reducidas: false });
    reflejo.mapping = THREE.EquirectangularReflectionMapping;
    escena.environment = reflejo;
    this.niebla = new THREE.Fog(0xffffff, 60, 500);
    escena.fog = this.niebla;
    this.fondos = [
      ...ZONAS.filter((z) => FONDOS[z].cielo !== FONDOS[RUTA.inicial].cielo).map((zona) => ({ malla: cieloReal(FONDOS[zona].cielo), zona })),
      ...ZONAS.map((zona) => {
        const { radio, alto, banda, grados = 360, pronto } = FONDOS[zona];
        return { malla: horizonte(radio, alto, banda, THREE.MathUtils.degToRad(grados), RUTA.inicial === 'costa' || zona === 'puerto' ? 0 : 160), zona, pronto };
      }),
    ];
    this.lejano.add(...this.fondos.map((f) => f.malla));
    escena.add(this.lejano);
    this.cielo = new THREE.HemisphereLight();
    escena.add(this.cielo);
    // La luz va más alta que el sol dibujado para que las sombras no sean interminables.
    this.sol = new THREE.DirectionalLight(0xffb070, 3.2);
    this.sol.position.set(-14, 20, -34);
    this.sol.target.position.set(0, 0, -8);
    const s = this.sol.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -22; s.camera.right = 22; s.camera.top = 26; s.camera.bottom = -26;
    s.camera.near = 1; s.camera.far = 170;
    s.bias = -0.0004;
    s.normalBias = 0.05;
    // Entre edificios, su sombra se calcula: el mapa solo llega a lo que rodea al coche.
    if (hay('centro')) (this.sol as unknown as { colorNode: THREE.Node }).colorNode = colorSolar;
    escena.add(this.sol, this.sol.target);
    this.ambientar(pesos(0));
  }

  /** Mezcla la luz, la niebla y el horizonte de los ambientes que tocan ahora. */
  ambientar(p: Pesos) {
    const zonas = ZONAS.filter((z) => p[z] > 0);
    const color = (destino: THREE.Color, k: 'niebla' | 'sol' | 'alto' | 'bajo') => {
      destino.setRGB(0, 0, 0);
      for (const z of zonas) destino.add(this.parcial.set(AIRE[z][k]).multiplyScalar(p[z]));
    };
    const numero = (k: 'cerca' | 'lejos' | 'brilloCielo' | 'fuerza' | 'relleno' | 'reflejos' | 'sombra' | 'disco') => zonas.reduce((t, z) => t + AIRE[z][k] * p[z], 0);
    color(this.niebla.color, 'niebla');
    this.niebla.near = numero('cerca');
    this.niebla.far = numero('lejos');
    const [disco, sombra] = [numero('disco'), numero('sombra')];
    this.discoSol.color.setRGB(2.4, 2.2, 1.8).multiplyScalar(disco);
    this.boveda.color.setScalar(numero('brilloCielo'));
    color(this.sol.color, 'sol');
    this.sol.intensity = numero('fuerza');
    fuerzaSolar.value.copy(this.sol.color).multiplyScalar(this.sol.intensity);
    color(this.cielo.color, 'alto');
    color(this.cielo.groundColor, 'bajo');
    this.cielo.intensity = numero('relleno');
    this.escena.environmentIntensity = numero('reflejos');
    this.cieloBase.visible = zonas.some((z) => FONDOS[z].cielo === FONDOS[RUTA.inicial].cielo);
    this.disco.visible = disco > 0;
    // Sin sol directo no hay sombras que calcular: la ciudad se ahorra ese trabajo.
    this.sol.shadow.autoUpdate = sombra > 0;
    this.sol.shadow.intensity = sombra;
    for (const { malla, zona, pronto } of this.fondos) {
      const v = pronto ? Math.max(0, p[zona] * 2 - 1) : p[zona];
      malla.visible = v > 0;
      (malla.material as THREE.MeshBasicMaterial).opacity = v;
    }
  }

  /** En las curvas es el paisaje lejano, con su luz, el que gira alrededor del coche. */
  orientar(rumbo: number) {
    this.lejano.rotation.y = rumbo;
    this.escena.environmentRotation.y = rumbo;
    this.direccionSol.copy(DIRECCION_SOL).applyAxisAngle(this.eje, rumbo);
    // Bien arriba, para que quepan bajo ella las copas de los árboles y también den sombra.
    this.sol.position.copy(LUZ).applyAxisAngle(this.eje, rumbo);
    orientarSombras(this.sol.position);
    this.sol.position.add(this.sol.target.position);
  }
}
