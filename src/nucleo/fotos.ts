import * as THREE from 'three/webgpu';

const cargador = new THREE.TextureLoader();
const pendientes: Promise<void>[] = [];

/** Fotografía del decorado. `reducidas`: guarda copias menores para verla de lejos; lo que siempre se ve grande no las necesita. Se puede usar en un material antes de que termine de llegar. */
export function foto(url: string, { color = true, repetir = false, nitidez = 4, reducidas = true } = {}): THREE.Texture {
  let t!: THREE.Texture;
  pendientes.push(new Promise((bien, mal) => {
    t = cargador.load(url, () => bien(), undefined, () => mal(new Error(`No se pudo cargar ${url}`)));
  }));
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = nitidez;
  if (!reducidas) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}

/** Termina cuando han llegado todas las pedidas hasta ahora. */
export const fotosListas = async () => { await Promise.all(pendientes); };
