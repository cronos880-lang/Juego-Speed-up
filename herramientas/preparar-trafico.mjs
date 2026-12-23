// Convierte los modelos reales del tráfico en versiones ligeras: una malla y una textura por vehículo.
// Uso: node herramientas/preparar-trafico.mjs carpeta-de-modelos salida.glb
// Necesita: @gltf-transform/core, extensions, functions, meshoptimizer y sharp (no forman parte del juego).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [carpeta, salida] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const clara = (r, g, b) => (r * 0.3 + g * 0.59 + b * 0.11) / 255;
const gris = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) < 28;
const rojo = (r, g, b) => r > 70 && g < r * 0.45 && b < r * 0.45;
const dentro = (u, v, cajas) => cajas.some(([a, b, c, d]) => u > a && u < c && v > b && v < d);

/**
 * Cada pieza: parte de triángulos que se queda de cerca y de lejos, tamaño de su textura y cómo se pinta.
 * Con `otras: null` se descartan las piezas que no estén en la lista.
 * `pixel` devuelve [r, g, b, tinte, rugosidad, luz]: tinte es cuánto toma del color de cada coche.
 */
const VEHICULOS = {
  mazda6: {
    archivo: 'mazda6/scene.gltf', eje: '-x', largo: 4.8, lado: 1024,
    piezas: { 'Scene_-_Root': { cerca: 0.8, lejos: 0.16, lado: 1024, pixel: (r, g, b, u, v) => {
      const l = clara(r, g, b);
      const ruedas = u > 0.71 && v > 0.44;
      const faro = dentro(u, v, [[0.185, 0.8, 0.265, 0.92], [0.42, 0.8, 0.485, 0.92]]);
      const piloto = dentro(u, v, [[0.17, 0.1, 0.26, 0.21], [0.36, 0.1, 0.46, 0.21]]);
      if (rojo(r, g, b)) return [r, g, b, 0, 0.25, 1];
      if (faro) return [r, g, b, 0, 0.15, l > 0.45 ? 0.22 : 0];
      if (ruedas || (piloto && l < 0.76)) return [r * 0.8, g * 0.8, b * 0.8, 0, 0.35, 0];
      return [r, g, b, gris(r, g, b) ? Math.min(1, Math.max(0, (l - 0.2) / 0.08)) : 0, l < 0.24 ? 0.12 : 0.34, 0];
    } } },
  },
  claseE: {
    archivo: 'claseE/scene.gltf', eje: '-z', largo: 4.87, lado: 1024,
    omitir: /salon|leather|inside|brakes/, nodos: /SteeringWheel|Gauge/,
    piezas: {
      mat_body: { cerca: 0.075, lejos: 0.012, color: [205, 205, 205, 1, 0.34, 0] },
      mat_glass: { cerca: 0.12, lejos: 0.05, color: [9, 11, 14, 0, 0.06, 0] },
      mat_wheels: { cerca: 0.05, lejos: 0.008, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.4, 0] },
      mat_tires: { cerca: 0.1, lejos: 0.03, color: [13, 13, 14, 0, 0.9, 0] },
      mat_plastic: { cerca: 0.03, lejos: 0.004, color: [14, 14, 16, 0, 0.55, 0] },
      mat_bottom: { cerca: 0.03, lejos: 0.005, color: [10, 10, 11, 0, 0.9, 0] },
      mat_rubber: { cerca: 0.02, lejos: 0.001, color: [10, 10, 11, 0, 0.8, 0] },
      mat_chrome: { cerca: 0.05, lejos: 0.008, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.25, 0] },
      mat_lights: { cerca: 0.1, lejos: 0.03, lado: 512, pixel: (r, g, b) => [r, g, b, 0, 0.2, rojo(r, g, b) ? 1 : clara(r, g, b) * 0.35] },
      mat_lights_glass: { cerca: 0.12, lejos: 0.05, lado: 512, pixel: (r, g, b) => [r, g, b, 0, 0.12, rojo(r, g, b) ? 1 : clara(r, g, b) * 0.4] },
      mat_lights_glass2: null,
    },
  },
  sprinter: {
    archivo: 'sprinter.glb', eje: 'z', largo: 5.85, lado: 1024, recorte: 3, omitir: /Interrieur/,
    piezas: {
      Phare: { cerca: 0.5, lejos: 0.1, lado: 512, pixel: (r, g, b) => [r, g, b, 0, 0.2, clara(r, g, b) * 0.45] },
      Carrosserie: { cerca: 0.5, lejos: 0.08, lado: 512, pixel: (r, g, b) => [r, g, b, gris(r, g, b) ? Math.min(1, Math.max(0, (clara(r, g, b) - 0.35) / 0.3)) : 0, 0.36, rojo(r, g, b) ? 1 : 0] },
      Carrosserie_5: { cerca: 0.8, lejos: 0.3, lado: 256, pixel: (r, g, b) => [r, g, b, gris(r, g, b) && clara(r, g, b) > 0.45 ? 1 : 0, 0.36, 0] },
      Chassis: { cerca: 0.45, lejos: 0.08, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.6, rojo(r, g, b) ? 1 : 0] },
      Chassis_2: { cerca: 0.6, lejos: 0.1, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.6, 0] },
      Autre: { cerca: 0.3, lejos: 0.05, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.5, rojo(r, g, b) ? 1 : 0] },
      Vitre: { cerca: 1, lejos: 0.3, color: [9, 11, 14, 0, 0.06, 0] },
      Porte_2__0: { cerca: 1, lejos: 1, color: [9, 11, 14, 0, 0.06, 0] },
      material: { cerca: 0.3, lejos: 0.05, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.6, 0] },
    },
  },
  camion: {
    archivo: 'camion/scene.gltf', eje: 'x', ancho: 2.5, lado: 1024, encoger: true,
    piezas: { Truck: { cerca: 1, lejos: 0.45, lado: 1024, pixel: (r, g, b, u, v) => {
      // Fuera los rótulos del contenedor; la cabina amarilla pasa a gris claro para poder pintarla.
      if (v < 0.43 && u < 0.84 && b > r + 5) return [186, 186, 188, 0, 0.55, 0];
      if (r > 120 && b < r * 0.62) { const l = 60 + 150 * Math.min(1, clara(r, g, b) / 0.72); return [l, l, l, 1, 0.38, 0]; }
      return [r, g, b, 0, clara(r, g, b) > 0.4 ? 0.55 : 0.7, 0];
    } } },
  },
  golf2: {
    archivo: 'golf2.glb', eje: 'z', largo: 3.99, lado: 1024,
    piezas: {
      interior: { cerca: 0.3, lejos: 0.05, color: [22, 22, 25, 0, 0.8, 0] },
      seats: { cerca: 0.12, lejos: 0.01, color: [24, 24, 27, 0, 0.85, 0] },
      lights: { cerca: 1, lejos: 0.7, lado: 512, pixel: (r, g, b) => [r, g, b, 0, 0.2, rojo(r, g, b) ? 1 : gris(r, g, b) ? clara(r, g, b) * 0.4 : 0] },
      metal: { cerca: 0.7, lejos: 0.2, color: [120, 122, 126, 0, 0.35, 0] },
      mirror: { cerca: 1, lejos: 0, color: [150, 152, 156, 0, 0.1, 0] },
      paint: { cerca: 0.95, lejos: 0.3, color: [205, 205, 205, 1, 0.36, 0] },
      plastic: { cerca: 0.6, lejos: 0.09, color: [30, 30, 32, 0, 0.6, 0] },
      window: { cerca: 1, lejos: 0.6, color: [12, 14, 17, 0, 0.06, 0] },
      hoodcap: { cerca: 0.6, lejos: 0.12, color: [140, 142, 146, 0, 0.4, 0] },
      tire: { cerca: 0.55, lejos: 0.12, color: [13, 13, 14, 0, 0.9, 0] },
    },
  },
  m3: {
    archivo: 'm3.glb', eje: 'z', largo: 4.49, lado: 256, otras: null,
    piezas: {
      'Car_Paint_-_All_Colors': { cerca: 0.36, lejos: 0.07, color: [205, 205, 205, 1, 0.32, 0] },
      'Glass_ext-tinted': { cerca: 0.7, lejos: 0.3, color: [11, 13, 16, 0, 0.06, 0] },
      Window_Border: { cerca: 0.4, lejos: 0.05, color: [12, 12, 13, 0, 0.4, 0] },
      Plastic_ext_gloss: { cerca: 0.03, lejos: 0.004, color: [14, 14, 15, 0, 0.4, 0] },
      Plastic_ext_matt: { cerca: 0.3, lejos: 0.03, color: [16, 16, 17, 0, 0.7, 0] },
      Metal_ext_rough: { cerca: 0.12, lejos: 0.02, color: [140, 142, 146, 0, 0.3, 0] },
      Black_Diffuse: { cerca: 1, lejos: 0.6, color: [10, 10, 11, 0, 0.9, 0] },
      Internals: { cerca: 0.6, lejos: 0.1, color: [10, 10, 11, 0, 0.9, 0] },
      Headlight_Metal: { cerca: 0.12, lejos: 0.02, color: [175, 178, 184, 0, 0.2, 0.1] },
      Headlamp_bulb: { cerca: 0.5, lejos: 0.3, color: [255, 246, 225, 0, 0.2, 0.7] },
      'Glass_-_Clear_-_Ridged_-_UV': { cerca: 0.25, lejos: 0.1, color: [190, 190, 196, 0, 0.15, 0.08] },
      'Metal_-_Chrome_-_Rough_0.003': { cerca: 0.08, lejos: 0.01, color: [165, 168, 174, 0, 0.15, 0] },
      'Metal_-_Chrome_-_Rough_0.2': { cerca: 0.15, lejos: 0.02, color: [40, 40, 43, 0, 0.3, 0] },
      Alu_ext: { cerca: 0.055, lejos: 0.012, color: [150, 153, 158, 0, 0.3, 0] },
      'Glass_-_Red_-_Bump': { cerca: 0.12, lejos: 0.05, color: [190, 14, 8, 0, 0.2, 1] },
      'Glass_ext-red': { cerca: 0.5, lejos: 0.2, color: [150, 10, 6, 0, 0.12, 0.8] },
      'Glass_-_Red_-_Rough_0.4': { cerca: 0.5, lejos: 0.2, color: [190, 14, 8, 0, 0.2, 1] },
      Leather_BK_glossy: { cerca: 0.12, lejos: 0.01, color: [22, 20, 20, 0, 0.7, 0] },
      Brake_Disc: { cerca: 0.04, lejos: 0, color: [80, 80, 84, 0, 0.4, 0] },
      'tire-low': { cerca: 0.14, lejos: 0.04, color: [13, 13, 14, 0, 0.9, 0] },
    },
  },
  z280: {
    archivo: 'z280.glb', eje: 'z', largo: 4.42, lado: 256, otras: null,
    piezas: {
      '280z_Brake_lamp': { cerca: 0.8, lejos: 0.3, color: [170, 12, 8, 0, 0.2, 1] },
      '280z_CarPaint': { cerca: 0.7, lejos: 0.13, color: [205, 205, 205, 1, 0.32, 0] },
      '280z_Reverse_lamp': { cerca: 1, lejos: 0.4, color: [170, 170, 176, 0, 0.2, 0] },
      '280z_Carbon': { cerca: 0.5, lejos: 0.1, color: [16, 16, 18, 0, 0.35, 0] },
      '280z_Windows': { cerca: 1, lejos: 0.4, color: [9, 11, 14, 0, 0.06, 0] },
      '280z_Plastic': { cerca: 0.3, lejos: 0.03, color: [14, 14, 15, 0, 0.5, 0] },
      '280z_Chrome': { cerca: 0.12, lejos: 0.02, color: [160, 162, 168, 0, 0.18, 0] },
      '280z_Headlight_lamp': { cerca: 0.12, lejos: 0.05, color: [255, 244, 220, 0, 0.2, 0.7] },
      '280z_Turnsignal_lamp': { cerca: 0.2, lejos: 0.05, color: [190, 100, 30, 0, 0.2, 0.1] },
      '280z_Blackout': { cerca: 1, lejos: 0.3, color: [8, 8, 9, 0, 0.9, 0] },
      SSR_Rim: { cerca: 0.07, lejos: 0.012, color: [46, 47, 50, 0, 0.35, 0] },
      SSR_Tire: { cerca: 0.4, lejos: 0.1, color: [13, 13, 14, 0, 0.9, 0] },
    },
  },
  dmc: {
    archivo: 'dmc.glb', eje: 'z', largo: 4.27, lado: 256, otras: null,
    // Acero sin pintar: no cambia de color.
    piezas: {
      Material: { cerca: 0.16, lejos: 0.03, color: [128, 130, 134, 0, 0.3, 0] },
      'Material.006': { cerca: 0.3, lejos: 0.06, color: [18, 18, 20, 0, 0.7, 0] },
      'Material.001': { cerca: 0.08, lejos: 0.015, color: [16, 16, 18, 0, 0.6, 0] },
      'Material.002': { cerca: 0.15, lejos: 0.02, color: [48, 48, 51, 0, 0.5, 0] },
      'Material.003': { cerca: 0.25, lejos: 0.04, color: [30, 27, 26, 0, 0.8, 0] },
      'Material.011': { cerca: 0.3, lejos: 0.05, color: [180, 14, 8, 0, 0.2, 1] },
      'Material.012': { cerca: 0.3, lejos: 0.05, color: [180, 14, 8, 0, 0.2, 1] },
      'Material.013': { cerca: 0.1, lejos: 0.02, color: [150, 150, 156, 0, 0.2, 0] },
      'Material.007': { cerca: 0.1, lejos: 0.02, color: [180, 14, 8, 0, 0.2, 1] },
      Glass: { cerca: 0.6, lejos: 0.2, color: [9, 11, 14, 0, 0.06, 0] },
      Light1: { cerca: 1, lejos: 1, color: [255, 244, 220, 0, 0.2, 0.7] },
      'Material.015': { cerca: 1, lejos: 1, color: [220, 130, 40, 0, 0.2, 0.3] },
      'Material.009': { cerca: 0.1, lejos: 0.015, color: [135, 137, 142, 0, 0.35, 0] },
      'Material.010': { cerca: 0.15, lejos: 0.04, color: [13, 13, 14, 0, 0.9, 0] },
    },
  },
  brougham: {
    archivo: 'brougham.glb', eje: 'z', largo: 5.61, lado: 256, otras: null,
    piezas: {
      Paint: { cerca: 1, lejos: 0.4, color: [205, 205, 205, 1, 0.3, 0] },
      Chrome: { cerca: 0.16, lejos: 0.022, color: [150, 152, 158, 0, 0.18, 0] },
      Window: { cerca: 1, lejos: 0.6, color: [10, 12, 15, 0, 0.06, 0] },
      Interior: { cerca: 0.14, lejos: 0.02, color: [46, 14, 14, 0, 0.8, 0] },
      Black: { cerca: 0.1, lejos: 0, color: [14, 14, 15, 0, 0.8, 0] },
      Front: { cerca: 0.6, lejos: 0.2, color: [58, 58, 62, 0, 0.35, 0] },
      'Material.001': { cerca: 0.3, lejos: 0.05, color: [14, 14, 15, 0, 0.7, 0] },
      Headlight_light: { cerca: 1, lejos: 0.5, color: [255, 244, 220, 0, 0.2, 0.7] },
      Blink: { cerca: 1, lejos: 0.4, color: [210, 110, 25, 0, 0.2, 0.2] },
      Brake: { cerca: 0.05, lejos: 0.02, color: [185, 12, 8, 0, 0.2, 1] },
      'Plate.001': { cerca: 0.3, lejos: 0.1, color: [190, 190, 190, 0, 0.5, 0] },
      EmblemWhite: { cerca: 0.5, lejos: 0.2, color: [205, 205, 200, 0, 0.6, 0] },
      EmblemBlack: { cerca: 0.05, lejos: 0.008, color: [13, 13, 14, 0, 0.9, 0] },
    },
  },
  deville: {
    archivo: 'deville.glb', eje: 'z', largo: 5.7, lado: 256, otras: null,
    piezas: {
      car_colour: { cerca: 0.7, lejos: 0.12, color: [205, 205, 205, 1, 0.3, 0] },
      silver: { cerca: 0.13, lejos: 0.02, color: [160, 162, 168, 0, 0.18, 0] },
      tyre: { cerca: 0.08, lejos: 0.012, color: [13, 13, 14, 0, 0.8, 0] },
      cloth: { cerca: 1, lejos: 0.4, color: [205, 200, 188, 0, 0.8, 0] },
      TAILIGHT: { cerca: 1, lejos: 0.4, color: [185, 12, 8, 0, 0.2, 1] },
      head_light: { cerca: 0.3, lejos: 0.08, color: [255, 244, 220, 0, 0.2, 0.6] },
      glass: { cerca: 1, lejos: 0.4, color: [10, 12, 15, 0, 0.06, 0] },
      plate: { cerca: 1, lejos: 0.4, color: [14, 14, 15, 0, 0.6, 0] },
      material_0: { cerca: 0.1, lejos: 0.03, color: [255, 244, 220, 0, 0.2, 0.6] },
      TYRE_SDE: { cerca: 1, lejos: 0.4, color: [205, 205, 200, 0, 0.6, 0] },
    },
  },
  trailer: {
    archivo: 'trailer/scene.gltf', eje: 'z', ancho: 2.55, lado: 512, holgura: 0.1,
    piezas: {
      // El remolque naranja con rótulos pasa a blanco liso; la cabina, a gris para poder pintarla.
      semiside_sub: { cerca: 1, lejos: 1, lado: 256, pixel: (r, g, b, u) => { const l = (u * 26) % 1 < 0.14 ? 158 : 205; return [l, l, l + 3, 0, 0.5, 0]; } },
      semifront_sub: { cerca: 1, lejos: 1, color: [196, 197, 200, 0, 0.5, 0] },
      semiback_sub: { cerca: 1, lejos: 1, lado: 128, pixel: (r, g, b, u) => { const l = Math.abs(u - 0.5) < 0.012 || Math.abs(u - 0.26) < 0.01 || Math.abs(u - 0.74) < 0.01 ? 95 : 196; return [l, l, l + 3, 0, 0.5, 0]; } },
      semitrrf_sub: { cerca: 1, lejos: 1, color: [200, 201, 204, 0, 0.55, 0] },
      semigrill_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r, g, b, u, v) => { const l = v < 0.84 && v > 0.1 && u > 0.05 && u < 0.95 && Math.floor(v * 44) % 2 ? 40 : 165; return [l, l, l + 4, 0, 0.2, 0]; } },
      semibump_sub: { cerca: 1, lejos: 1, color: [46, 47, 50, 0, 0.35, 0] },
      semiltr_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r, g, b) => [r, g, b, 0, 0.2, clara(r, g, b) * 0.9] },
      semiltf_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r, g, b) => [r, g, b, 0, 0.2, clara(r, g, b) * 0.9] },
      semiwin_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r) => (r > 100 ? [205, 205, 205, 1, 0.34, 0] : [10, 12, 15, 0, 0.06, 0]) },
      semisideb_sub: { cerca: 1, lejos: 1, color: [205, 205, 205, 1, 0.34, 0] },
      semisidecb_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r, g, b, u, v) => (v > 0.62 && r < 100 ? [10, 12, 15, 0, 0.06, 0] : [205, 205, 205, 1, 0.34, 0]) },
      semisidec2_sub: { cerca: 1, lejos: 1, lado: 64, pixel: (r, g, b, u, v) => (v > 0.62 && r < 100 ? [10, 12, 15, 0, 0.06, 0] : [205, 205, 205, 1, 0.34, 0]) },
      semicabb2_sub: { cerca: 1, lejos: 1, color: [205, 205, 205, 1, 0.34, 0] },
      semiblack_sub: { cerca: 1, lejos: 0.4, color: [17, 17, 19, 0, 0.7, 0] },
      semiplate_sub: { cerca: 1, lejos: 0.5, color: [170, 170, 172, 0, 0.5, 0] },
      semitaillt_sub: { cerca: 1, lejos: 1, color: [190, 12, 8, 0, 0.2, 1] },
      semitrb_sub: { cerca: 0.6, lejos: 0.09, lado: 256, pixel: (r, g, b) => [r, g, b, 0, 0.7, 0] },
      semitrf_sub: { cerca: 0.7, lejos: 0.2, lado: 128, pixel: (r, g, b) => [r, g, b, 0, 0.7, 0] },
      semisilv_sub: { cerca: 0.6, lejos: 0.1, color: [150, 152, 157, 0, 0.22, 0] },
      semisilbmp_sub: { cerca: 1, lejos: 0.5, color: [130, 132, 137, 0, 0.25, 0] },
      semisilv2_sub: { cerca: 1, lejos: 0.5, color: [150, 152, 157, 0, 0.22, 0] },
      semired_sub: { cerca: 1, lejos: 0.5, color: [230, 130, 40, 0, 0.3, 0.7] },
      semiorg_sub: { cerca: 0.6, lejos: 0.12, color: [205, 205, 205, 1, 0.34, 0] },
    },
  },
};

/** Lee una pieza ya colocada en su sitio, como lista de triángulos sueltos. */
function leer(doc, v) {
  const piezas = new Map();
  for (const n of doc.getRoot().listNodes()) {
    const malla = n.getMesh();
    if (!malla || v.nodos?.test(n.getName())) continue;
    const w = n.getWorldMatrix();
    const espejo = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]) < 0;
    for (const p of malla.listPrimitives()) {
      const nombre = p.getMaterial()?.getName() ?? '';
      if (v.omitir?.test(nombre)) continue;
      if (!(nombre in v.piezas) && !('otras' in v)) throw new Error(`Pieza sin configurar: ${nombre}`);
      if (!v.piezas[nombre]) continue;
      const e = piezas.get(nombre) ?? { pos: [], nor: [], uv: [], material: p.getMaterial() };
      piezas.set(nombre, e);
      const [P, N, U, I] = [p.getAttribute('POSITION'), p.getAttribute('NORMAL'), p.getAttribute('TEXCOORD_0'), p.getIndices()];
      const a = [];
      for (let t = 0; t < I.getCount(); t += 3) {
        for (const k of espejo ? [0, 2, 1] : [0, 1, 2]) {
          const i = I.getScalar(t + k);
          P.getElement(i, a);
          for (let c = 0; c < 3; c++) e.pos.push(w[c] * a[0] + w[4 + c] * a[1] + w[8 + c] * a[2] + w[12 + c]);
          N.getElement(i, a);
          const n2 = [0, 1, 2].map((c) => w[c] * a[0] + w[4 + c] * a[1] + w[8 + c] * a[2]);
          const l = Math.hypot(...n2) || 1;
          e.nor.push(...n2.map((x) => x / l));
          if (U) U.getElement(i, a); else a[0] = a[1] = 0.5;
          e.uv.push(a[0], a[1]);
        }
      }
    }
  }
  return piezas;
}

/** Morro hacia -z, ruedas en el suelo, centrado y a su tamaño real. */
function colocar(piezas, v) {
  const giro = { x: (x, z) => [z, -x], '-x': (x, z) => [-z, x], z: (x, z) => [-x, -z], '-z': (x, z) => [x, z] }[v.eje];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const e of piezas.values()) {
    for (const lista of [e.pos, e.nor]) for (let i = 0; i < lista.length; i += 3) [lista[i], lista[i + 2]] = giro(lista[i], lista[i + 2]);
    if (v.recorte) {
      const q = { pos: [], nor: [], uv: [] };
      for (let t = 0; t < e.pos.length / 9; t++) {
        if ([2, 5, 8].some((k) => Math.abs(e.pos[t * 9 + k]) > v.recorte)) continue;
        q.pos.push(...e.pos.slice(t * 9, t * 9 + 9)); q.nor.push(...e.nor.slice(t * 9, t * 9 + 9)); q.uv.push(...e.uv.slice(t * 6, t * 6 + 6));
      }
      Object.assign(e, q);
    }
    for (let i = 0; i < e.pos.length; i++) { min[i % 3] = Math.min(min[i % 3], e.pos[i]); max[i % 3] = Math.max(max[i % 3], e.pos[i]); }
  }
  const escala = v.largo ? v.largo / (max[2] - min[2]) : v.ancho / (max[0] - min[0]);
  const c = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  // El remolque se acorta solo entre ejes, para que las ruedas sigan redondas.
  const [A, B, K] = [-1.5, 3.4, 0.55];
  const z2 = (z) => (z < A ? z : z < B ? A + (z - A) * K : A + (B - A) * K + z - B) + ((B - A) * (1 - K)) / 2;
  for (const e of piezas.values()) for (let i = 0; i < e.pos.length; i++) {
    e.pos[i] = (e.pos[i] - c[i % 3]) * escala;
    if (v.encoger && i % 3 === 2) e.pos[i] = z2(e.pos[i]);
  }
  return [0, 1, 2].map((i) => ((max[i] - min[i]) * escala).toFixed(2));
}

/** Junta las texturas de todas las piezas en una sola. */
async function atlas(piezas, v) {
  const L = v.lado;
  const color = Buffer.alloc(L * L * 3);
  const datos = Buffer.alloc(L * L * 3);
  let [x, y, alto] = [0, 0, 0];
  for (const [nombre, e] of [...piezas].sort((a, b) => (v.piezas[b[0]].lado ?? 32) - (v.piezas[a[0]].lado ?? 32))) {
    const p = v.piezas[nombre];
    const l = p.lado ?? 32;
    if (x + l > L) { x = 0; y += alto; alto = 0; }
    if (y + l > L) throw new Error('No cabe todo en la textura');
    let img = null;
    if (p.pixel) {
      const t = e.material.getBaseColorTexture() ?? e.material.getExtension('KHR_materials_pbrSpecularGlossiness')?.getDiffuseTexture();
      const f = e.material.getBaseColorFactor();
      img = await sharp(t.getImage()).removeAlpha().resize(l, l, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer();
      for (let i = 0; i < img.length; i++) img[i] = Math.min(255, img[i] * Math.min(1, f[i % 3] ** 0.45));
    }
    for (let j = 0; j < l; j++) for (let i = 0; i < l; i++) {
      const o = ((y + j) * L + x + i) * 3;
      const k = (j * l + i) * 3;
      const c = p.color ?? p.pixel(img[k], img[k + 1], img[k + 2], i / l, j / l);
      for (let q = 0; q < 3; q++) { color[o + q] = Math.max(0, Math.min(255, c[q])); datos[o + q] = Math.round(255 * c[3 + q]); }
    }
    e.hueco = [x, y, l];
    x += l; alto = Math.max(alto, l);
  }
  const m = 0.75;
  for (const [nombre, e] of piezas) {
    const [hx, hy, l] = e.hueco;
    for (let t = 0; t < e.uv.length; t += 6) for (const c of [0, 1]) {
      const base = Math.floor(Math.min(e.uv[t + c], e.uv[t + 2 + c], e.uv[t + 4 + c]) + (v.holgura ?? 1e-4));
      for (const k of [0, 2, 4]) {
        const u = v.piezas[nombre].color ? 0.5 : Math.min(1, Math.max(0, e.uv[t + k + c] - base));
        e.uv[t + k + c] = ((c ? hy : hx) + m + u * (l - 2 * m)) / L;
      }
    }
  }
  const crudo = { raw: { width: L, height: L, channels: 3 } };
  return {
    color: await sharp(color, crudo).webp({ quality: 82 }).toBuffer(),
    datos: await sharp(datos, crudo).webp({ quality: 80 }).toBuffer(),
  };
}

/** Suelda vértices iguales y quita triángulos cuidando normales y textura. */
function simplificar(e, parte, error) {
  const vistos = new Map();
  const [pos, nor, uv, indices] = [[], [], [], []];
  for (let i = 0; i < e.pos.length / 3; i++) {
    const v = [...e.pos.slice(i * 3, i * 3 + 3), ...e.nor.slice(i * 3, i * 3 + 3), ...e.uv.slice(i * 2, i * 2 + 2)];
    const clave = v.map((x, k) => Math.round(x * (k < 3 ? 5000 : k < 6 ? 50 : 4000))).join();
    let j = vistos.get(clave);
    if (j === undefined) { j = pos.length / 3; vistos.set(clave, j); pos.push(...v.slice(0, 3)); nor.push(...v.slice(3, 6)); uv.push(...v.slice(6)); }
    indices.push(j);
  }
  let r = new Uint32Array(indices);
  if (parte < 1) {
    const atributos = new Float32Array((pos.length / 3) * 5);
    for (let i = 0; i < pos.length / 3; i++) atributos.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2] * 4, uv[i * 2 + 1] * 4], i * 5);
    [r] = MeshoptSimplifier.simplifyWithAttributes(r, new Float32Array(pos), 3, atributos, 5, [0.3, 0.3, 0.3, 1, 1], null, Math.floor((r.length * parte) / 3) * 3, error, ['Permissive', 'Prune', 'ErrorAbsolute']);
  }
  return { pos, nor, uv, indices: r };
}

const doc = new Document();
const bufer = doc.createBuffer();
const escena = doc.createScene();
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const [nombre, v] of Object.entries(VEHICULOS)) {
  const piezas = leer(await io.read(`${carpeta}/${v.archivo}`), v);
  const medidas = colocar(piezas, v);
  const t = await atlas(piezas, v);
  const material = doc.createMaterial(nombre)
    .setBaseColorTexture(doc.createTexture(`${nombre}-color`).setImage(t.color).setMimeType('image/webp'))
    .setMetallicRoughnessTexture(doc.createTexture(`${nombre}-datos`).setImage(t.datos).setMimeType('image/webp'));
  const cuenta = [];
  for (const [nivel, error] of [['cerca', 0.03], ['lejos', 0.2]]) {
    const [pos, nor, uv, ind] = [[], [], [], []];
    for (const [pieza, e] of piezas) {
      if (!v.piezas[pieza][nivel]) continue;
      const s = simplificar(e, v.piezas[pieza][nivel], error);
      const base = pos.length / 3;
      for (const x of s.pos) pos.push(x);
      for (const x of s.nor) nor.push(x);
      for (const x of s.uv) uv.push(x);
      for (const i of s.indices) ind.push(i + base);
    }
    const ac = (tipo, lista) => doc.createAccessor().setType(tipo).setArray(lista).setBuffer(bufer);
    const p = doc.createPrimitive().setMaterial(material).setIndices(ac('SCALAR', new Uint32Array(ind)))
      .setAttribute('POSITION', ac('VEC3', new Float32Array(pos))).setAttribute('NORMAL', ac('VEC3', new Float32Array(nor))).setAttribute('TEXCOORD_0', ac('VEC2', new Float32Array(uv)));
    escena.addChild(doc.createNode(`${nombre}-${nivel}`).setMesh(doc.createMesh(`${nombre}-${nivel}`).addPrimitive(p)));
    cuenta.push(ind.length / 3);
  }
  console.log(nombre, medidas.join(' × '), 'triángulos', cuenta.join(' / '), 'texturas', t.color.length, t.datos.length);
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeNormal: 10 }));
await io.write(salida, doc);
