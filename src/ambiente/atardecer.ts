import * as THREE from 'three/webgpu';
import type { Pesos, Zona } from './zonas';
import { mancha } from '../nucleo/geometria';
import { foto } from '../nucleo/fotos';
import cieloBosque from '../recursos/decorado/cielo-bosque.webp?url';
import cieloCiudad from '../recursos/decorado/cielo-ciudad.webp?url';
import cieloCosta from '../recursos/decorado/cielo-costa.webp?url';
import horizonteBosque from '../recursos/decorado/horizonte-bosque.webp?url';
import horizonteCiudad from '../recursos/decorado/horizonte-ciudad.webp?url';
import horizonteCosta from '../recursos/decorado/horizonte-costa.webp?url';
import reflejoCosta from '../recursos/decorado/reflejo-costa.webp?url';

/** Luz, cielo y niebla de cada ambiente. */
const AIRE: Record<Zona, { niebla: number; cerca: number; lejos: number; cielo: number; brilloCielo: number; sol: number; fuerza: number; alto: number; bajo: number; relleno: number; reflejos: number }> = {
  costa: { niebla: 0xb98463, cerca: 70, lejos: 900, cielo: 0xffffff, brilloCielo: 1.35, sol: 0xffc48c, fuerza: 3.4, alto: 0xa9adc8, bajo: 0x7a6250, relleno: 1.15, reflejos: 0.75 },
  // Hora azul: el sol ya no llega a la calle y mandan farolas y escaparates.
  ciudad: { niebla: 0x47516a, cerca: 60, lejos: 640, cielo: 0xffffff, brilloCielo: 1, sol: 0xa8b4dc, fuerza: 0.4, alto: 0xa3b2cc, bajo: 0xa88456, relleno: 2.3, reflejos: 0.3 },
  // Tarde de montaña: sol bajo entre los árboles y bruma clara.
  bosque: { niebla: 0xb0a496, cerca: 35, lejos: 520, cielo: 0xffffff, brilloCielo: 1.15, sol: 0xffd6a0, fuerza: 3.8, alto: 0xbccbdc, bajo: 0x6b6444, relleno: 1.35, reflejos: 0.5 },
};
/** Dirección del sol en el cielo, en grados a la izquierda del frente y de altura. */
const SOL = { giro: 9, altura: 5.5 };

/** Hacia dónde está el sol en el cielo, con la carretera mirando a su rumbo inicial. */
export const DIRECCION_SOL = new THREE.Vector3(
  -Math.sin(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
  Math.sin(THREE.MathUtils.degToRad(SOL.altura)),
  -Math.cos(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
);

/** Horizonte fotografiado, en una banda alrededor: edificios lejanos o laderas de abetos. */
function horizonte(radio: number, alto: number, url: string, giro = Math.PI * 2): THREE.Mesh {
  const g = new THREE.CylinderGeometry(radio, radio, alto, 64, 1, true, Math.PI, giro).scale(-1, 1, 1);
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
  // El de la costa es opaco y va al final de lo opaco: donde ya hay algo delante no se vuelve a pintar.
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
  private readonly cieloCosta: THREE.Mesh;
  private readonly disco: THREE.Mesh;
  private readonly discoSol: THREE.MeshBasicMaterial;
  private readonly cielo: THREE.HemisphereLight;
  private readonly niebla: THREE.Fog;
  private readonly fondos: { malla: THREE.Mesh; zona: Zona }[];
  private readonly parcial = new THREE.Color();
  private readonly eje = new THREE.Vector3(0, 1, 0);

  constructor(private readonly escena: THREE.Scene) {
    this.cieloCosta = cieloReal(cieloCosta, true);
    this.boveda = this.cieloCosta.material as THREE.MeshBasicMaterial;
    this.lejano.add(this.cieloCosta);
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
    const reflejo = foto(reflejoCosta, { reducidas: false });
    reflejo.mapping = THREE.EquirectangularReflectionMapping;
    escena.environment = reflejo;
    this.niebla = new THREE.Fog(0xffffff, 60, 500);
    escena.fog = this.niebla;
    this.fondos = [
      { malla: cieloReal(cieloCiudad), zona: 'ciudad' }, { malla: cieloReal(cieloBosque), zona: 'bosque' },
      { malla: horizonte(960, 260, horizonteCiudad), zona: 'ciudad' }, { malla: horizonte(950, 250, horizonteBosque), zona: 'bosque' },
      { malla: horizonte(960, 250, horizonteCosta, (190 / 180) * Math.PI), zona: 'costa' },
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
    escena.add(this.sol, this.sol.target);
    this.ambientar({ costa: 1, ciudad: 0, bosque: 0 });
  }

  /** Mezcla la luz, la niebla y el horizonte de los ambientes que tocan ahora. */
  ambientar(p: Pesos) {
    const zonas = (Object.keys(AIRE) as Zona[]).filter((z) => p[z] > 0);
    const color = (destino: THREE.Color, k: 'niebla' | 'cielo' | 'sol' | 'alto' | 'bajo') => {
      destino.setRGB(0, 0, 0);
      for (const z of zonas) destino.add(this.parcial.set(AIRE[z][k]).multiplyScalar(p[z]));
    };
    const numero = (k: 'cerca' | 'lejos' | 'brilloCielo' | 'fuerza' | 'relleno' | 'reflejos') => zonas.reduce((t, z) => t + AIRE[z][k] * p[z], 0);
    color(this.niebla.color, 'niebla');
    this.niebla.near = numero('cerca');
    this.niebla.far = numero('lejos');
    color(this.boveda.color, 'cielo');
    // En la ciudad el sol ya se ha puesto.
    this.discoSol.color.setRGB(2.4, 2.2, 1.8).multiplyScalar(p.costa + p.bosque * 0.55);
    this.boveda.color.multiplyScalar(numero('brilloCielo'));
    color(this.sol.color, 'sol');
    this.sol.intensity = numero('fuerza');
    color(this.cielo.color, 'alto');
    color(this.cielo.groundColor, 'bajo');
    this.cielo.intensity = numero('relleno');
    this.escena.environmentIntensity = numero('reflejos');
    this.cieloCosta.visible = p.costa > 0;
    this.disco.visible = p.ciudad < 1;
    // Sin sol directo no hay sombras que calcular: la ciudad se ahorra ese trabajo.
    this.sol.shadow.autoUpdate = p.ciudad < 1;
    this.sol.shadow.intensity = 1 - p.ciudad;
    for (const { malla, zona } of this.fondos) {
      // El horizonte del bosque se va antes de que aparezca el mar.
      const v = zona === 'bosque' && malla === this.fondos[3]!.malla ? Math.max(0, p[zona] * 2 - 1) : p[zona];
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
    this.sol.position.set(-14, 20, -26).multiplyScalar(2.5).applyAxisAngle(this.eje, rumbo).add(this.sol.target.position);
  }
}
