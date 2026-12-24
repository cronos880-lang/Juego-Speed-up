// Una ficha por coche. Campos:
//  giro: grados sobre la vertical para dejar el morro en -z; escala; fijo: no recolocar el origen
//  ruedas: nombre (ruta de nodos|material) de lo que gira; pinzas: lo que no gira aunque cuelgue de la rueda; enderezar: nodos de rueda girados
//  piezas: [nombre, material o función, finura, condición]. Vale la primera que encaja; material null = quitar; finura 2 = admite el doble de error.
//    La condición recibe {c: centro (ya en coordenadas del juego), g: normal, uv, r: distancia al eje de la rueda, suelta: {tris, caja}}
//  ancho: corrección de la anchura (1 = la del original); forro: condición de la chapa del techo que se dobla por dentro, en modelos sin interior
//  radio: iguala las cuatro ruedas a ese radio; lejosDesde: triángulos de la versión intermedia de la que sale 'lejos'
//  previo: error (m) de un primer aligerado, para modelos muy densos; ocultos: opciones de ocultos.mjs
//  bloques: [material, mínimo, máximo] tapa huecos; cerca/lejos: triángulos pedidos; lejosQuitar / lejosConservar: condición de lo que sobra, o del interior que se queda, de lejos; cabina: lista de [mínimo, máximo] de los bultos oscuros (si no, se calcula); radios/llanta: ruedas de lejos
const darVuelta = (t) => { t.p = [6, 7, 8, 3, 4, 5, 0, 1, 2].map((i) => t.p[i]); t.n = [6, 7, 8, 3, 4, 5, 0, 1, 2].map((i) => -t.n[i]); t.g = t.g.map((x) => -x); };
export const FICHAS = {
  m3: {
    giro: 180, cerca: 42000, ruedas: /-spin\//,
    piezas: [
      [/Felge/, (t) => (t.suelta.tris === 768 ? 'goma' : 'metal')],
      [/caliper/, 'freno', 2],
      [/rueckleuchten/, (t) => (Math.max(-t.suelta.caja[0], t.suelta.caja[3]) > 0.6 ? 'pilotos' : 'freno')],
      [/Lampenfassung/, (t) => (/sicht/.test(t.nombre) || t.suelta.tris === 184 ? 'negro' : 'faros')],
      [/Car_glass/, (t) => (t.c[2] < -1.55 ? null : 'cristal')], [/Car_Body/, 'pintura'], [/chrome/, 'metal'], [/plastik/, 'negro'],
      [/display|control/, null], [/Harness/, 'freno', 4], [/Seat/, 'cuero', 4], [/Cabin|steering/, 'interior', 4],
    ],
    // Fondo negro tras las rejillas y las tomas del capó, que en el original están abiertas.
    bloques: [['negro', [-0.42, 0.14, -1.95], [0.42, 0.56, -0.9]], ['negro', [-0.45, 0.14, 1.75], [0.45, 0.42, 2.2]], ['negro', [-0.61, 0.1, 1.75], [0.61, 0.42, 2.1]], ['negro', [-0.74, 0.14, 1.75], [0.74, 0.42, 1.98]]],
    // Las ruedas de un lado vienen con las caras del revés.
    arreglar: (tris) => tris.filter((t) => /Felge/.test(t.nombre) && t.c[0] > 0).forEach(darVuelta),
    copyright: 'Basado en «Bmw M3 Gt3» de Neubi (blendswap.com/blends/view/19869), CC0 1.0. Modificado: aligerado, sin texturas y adaptado.',
  },
  concepto: {
    giro: 180, cerca: 44000, ruedas: /\/Wheel(Front|Rear)[LR]|^Wheel/, pinzas: /BrakePad/, enderezar: /^WheelFront[LR]$/, radios: 'negro',
    piezas: [
      [/License Plate|Emblem|Pedal|Floormats|Axles/, null], [/WindshieldWipers\|/, 'negro', 5],
      [/Tire/, 'goma'], [/Rim2|Rim1|Disc/, (t) => (/Rim1/.test(t.nombre) ? 'negro' : 'metal')], [/BrakePad/, 'freno', 3],
      [/Brakelight/, 'pilotos'], [/Signallight/, 'freno'], [/Headlight/, 'faros'],
      [/\|Glass/, 'cristal'], [/Mirror\|/, 'cromo'], [/Paint 1/, 'pintura'], [/Paint 2/, 'negro'],
      [/Interior 3/, 'cuero', 4], [/Interior/, 'interior', 4], [/./, 'negro', 2],
    ],
    copyright: 'Basado en «Car Concept» de Eric Chadwick / Darmstadt Graphics Group (Khronos glTF Sample Assets), a partir de «Free Concept Car 004» de Unity Fan (dominio público), CC BY 4.0. Modificado: sin logotipos, aligerado, sin texturas y adaptado.',
  },
  p911: {
    giro: 180, fijo: true, cerca: 42000, ruedas: /-spin/,
    piezas: [
      [/license|logo|Red_Controls|Satin|Display/, null],
      [/\|paint/, 'pintura', 0.6], [/\|window/, 'cristal'], [/\|glass/, (t) => (t.c[2] < 0 ? null : 'cristal')], [/\|lights/, 'faros'], [/\|rubber/, 'goma'],
      [/\|(plastic|full_black)/, 'negro'], [/\|silver/, 'metal'], [/\|Material.001/, 'amarillo', 3],
      // La misma textura lleva los pilotos, la tira roja y las letras de detrás.
      [/tex_shiny/, (t) => (t.uv[1] > 0.75 ? 'pilotos' : t.uv[1] > 0.64 ? 'freno' : null)],
      [/Seat_Leather/, 'cuero', 4], [/Carrera_/, 'interior', 5],
    ],
    copyright: 'Basado en «(FREE) Porsche 911 Carrera 4S» de Karol Miklas, CC BY-SA 4.0. Modificado: aligerado, sin texturas ni emblemas y adaptado; se distribuye con la misma licencia.',
  },
  f458: {
    fijo: true, cerca: 73000, peso: 0.09, ruedas: /wheel_[fr][lr]/, 
    // Descapotable: de lejos basta un hueco oscuro donde los asientos y el marco del parabrisas.
    cabina: [[[-0.66, 0.3, -0.5], [0.66, 0.74, 0.42]], [[-0.6, 0.6, 0.38], [0.6, 0.93, 0.56]], [[-0.62, 0.2, -1.95], [0.62, 0.5, -1.5]], [[-0.55, 0.4, 0.7], [0.55, 0.76, 1.8]]], lejosConservar: (t) => t.c[2] > 1.7 || t.c[2] < -1.95 || (t.c[1] > 0.95 && t.c[2] < 0.1),
    piezas: [
      // Caballos y letras de cromo, en el centro del morro y de la cola.
      [/metal_chrome/, null, 1, ({ suelta: { caja: b } }) => b[0] > -0.11 && b[3] < 0.11 && ((b[5] < -2.1 && b[4] < 0.34) || (b[2] > 1.9 && b[1] > 0.78))],
      [/\/(blue|steering_(red_lights|metal|centre|trim))\|/, null],
      [/yellow_trim/, 'pintura', 0.6], // los escudos quedan como tapas lisas
      [/\/brakes\|/, 'freno', 0.7], [/Taillight_Glass/, 'pilotos', 0.7], [/\/lights\|/, 'faros'], [/\/leds\|/, 'led'],
      [/Body_Color/, 'pintura', 0.6], [/Glass_Gray/, 'cristal'], [/\|Tires/, 'goma'], [/metal_gray/, 'metal'], [/metal_chrome/, 'cromo', 0.6], [/Ferrari_Yellow/, 'amarillo'],
      [/Carbon_Fiber/, 'negro', 4], [/plastic_gray/, 'negro'], [/Leather/, 'cuero', 3], [/nuts/, 'interior', 2], [/interior_(dark|light)/, 'interior', 1.8], [/Interior|Carpet/, 'interior', 3],
    ],
    copyright: 'Basado en «Ferrari 458 Italia» de vicent091036, CC BY 4.0. Modificado: aligerado, sin texturas ni emblemas y adaptado.',
  },
  corvette: {
    giro: 180, escala: 0.00503, cerca: 45000, previo: 0.0006, lejosDesde: 14000, ruedas: /(Rim|Brake Disc|Tire) (F|R)(L|R)/,
    bloques: [['negro', [-0.7, 0.5, 1.7], [0.7, 0.72, 2.04]]], // tapa la rendija sobre el paragolpes
    piezas: [
      [/Emblem|License|LicensePlate|Headlight_Cover|Blinker_Glass/, null], [/\|Chrome/, 'cromo', 1, (t) => Math.abs(t.suelta.caja[0]) < 0.62 && t.c[2] < 0], [/\|Chrome/, null], // el resto son rótulos
      [/Tire/, 'goma'], [/Lug_Nuts|Brake_Disc/, 'metal', 2], [/Rim/, 'metal'], [/Brake_Caliper/, 'amarillo', 3],
      [/Tail_Lights_Red_Cover$/, 'pilotos'], [/Tail_Lights_(White|Red_Cover_2)|Spoiler_Light/, 'freno'], [/Main_Headlight/, 'faros'], [/Daylight/, 'led'],
      [/Side_Reflectors_Cover/, (t) => (t.c[2] > 0 ? 'freno' : 'amarillo')], [/Reflectors/, 'metal', 2], [/Side_Mirrors/, 'cromo'],
      [/Car_Paint_2/, 'negro', 0.8], [/Car_Paint/, 'pintura', 0.8], [/Windows/, 'cristal'], [/Exhaust$/, 'metal'],
      [/Wipers|Mesh/, 'negro', 3], [/Interior/, 'interior', 4], [/./, 'negro', 1.5],
    ],
    copyright: 'Basado en «Chevrolet Corvette (C7)» de Martin Trafas (sketchfab.com/Bexxie), CC BY 4.0. Modificado: aligerado, sin texturas, emblemas ni matrícula, y adaptado.',
  },
  mclaren: {
    giro: -90, cerca: 42000, previo: 0.0006, radio: 0.35, ruedas: /\|(rim|rubber)__|Glanzwheel|rot\.|__40__|__29__|__30__|Weis|Logo\.rim|Cromium|Messing/,
    forro: (t) => t.c[1] > 0.95 && Math.abs(t.c[0]) < 0.75 && t.c[2] < 1.3 && t.c[2] > -1,
    // Sin interior en el original: suelo, asientos y salpicadero sencillos, oscuros tras el cristal.
    bloques: [['negro', [-0.68, 0.25, 1.45], [0.68, 0.84, 1.63]], ['negro', [-0.82, 0.71, 1.45], [0.82, 0.84, 1.6]], ['interior', [-0.68, 0.2, -0.75], [0.68, 0.5, 1.2]], ['interior', [-0.62, 0.5, -0.95], [0.62, 0.7, -0.5]], ['cuero', [-0.58, 0.5, 0.33], [-0.14, 0.9, 0.49]], ['cuero', [0.14, 0.5, 0.33], [0.58, 0.9, 0.49]], ['interior', [-0.6, 0.5, 0.5], [0.6, 0.82, 1.0]]],
    piezas: [
      [/FrontPlaque|stand|Logo\.rim|Metal-red|rot\.|__29__/, null], [/Metal-gray/, 'cromo', 1, (t) => t.suelta.tris > 60 && t.suelta.tris < 70 && Math.abs(t.c[0]) > 0.2], [/Metal-gray/, null],
      [/Car_rubber|rubber__/, 'goma'], [/Weis/, null], [/Cromium|Messing/, null], [/\|rim__/, 'metal'],
      [/glass\.headlights/, (t) => (t.c[2] > 0 ? 'pilotos' : null)], [/headights/, 'faros'], [/backights\.em/, 'pilotos'], [/backights\.off/, 'freno'], [/side_ind/, 'amarillo'],
      [/mirrors/, 'cromo'], [/\|glass/, 'cristal'], [/paint/, 'pintura', 0.7], [/dark__5/, 'negro', 3, (t) => t.c[1] > 0.88 && t.c[2] > 1.2], [/./, 'negro'],
    ],
    copyright: 'Basado en «Mclaren 720s» de Andrew Deltoro (sketchfab.com/AndrewDeltoro), versión de ItaStudio (github.com/simonsmh/ItaStudio), CC BY 4.0. Modificado: aligerado, sin texturas, rótulos ni matrícula, y adaptado.',
  },
  mustang: {
    escala: 1.629, ancho: 0.93, cerca: 44000, previo: 0.0004, lejosDesde: 14000, ruedas: /Wheel_01/,
    piezas: [
      [/seeklogo|Text|Circle\.001/, null], [/Caliper/, 'amarillo', 2], [/material_15/, 'goma'], [/Weels/, 'metal'], [/Wheel_01.*Silver/, 'metal', 2],
      [/Light_Material\.003/, 'pilotos'], [/Material\.007|Plane\.004_Material/, 'freno', 0.2], [/Light_LED/, 'led'], [/Light_Material\.006/, 'amarillo'], [/Light_Silver/, 'metal'], [/Light_Chrome/, (t) => (t.suelta.tris === 308 ? 'metal' : 'faros')], [/Light_Window/, 'faros'],
      [/Glass\.00[13]/, null], [/WindowGlass/, 'cristal'], [/CarPaint2/, 'pintura', 0.8], [/Coloured\.002|Chrome|Silver/, 'metal'],
      [/Plane\.01[01]/, 'negro', 1.7], [/Plane\.005/, 'negro', 2], [/Cube|Circle_/, 'interior', 3], [/./, 'negro', 1.5],
    ],
    arreglar: (tris) => tris.filter((t) => /rUMPF\.012/.test(t.nombre)).forEach((t) => { for (const i of [2, 5, 8]) t.p[i] += 0.012; }), // catadióptricos a ras del plástico
    copyright: 'Basado en «Mustang_GT 2018» de Demonic Arts (sketchfab.com/Jesterz86), versión de maxfcraft (github.com/maxfcraft/maxs-mustang), CC BY 4.0. Modificado: aligerado, sin texturas ni emblemas y adaptado.',
  },
  huracan: {
    giro: -90, cerca: 45000, previo: 0.0006, radio: 0.37, lejosDesde: 14000, ruedas: /rezzin|\|rim__8|bolts/,
    forro: (t) => t.c[1] > 0.95 && Math.abs(t.c[0]) < 0.75 && t.c[2] < 1 && t.c[2] > -1,
    bloques: [['interior', [-0.72, 0.2, -0.8], [0.72, 0.48, 1.0]], ['interior', [-0.66, 0.48, -1.05], [0.66, 0.7, -0.55]], ['cuero', [-0.58, 0.48, 0.33], [-0.14, 0.88, 0.49]], ['cuero', [0.14, 0.48, 0.33], [0.58, 0.88, 0.49]], ['interior', [-0.66, 0.48, 0.5], [0.66, 0.8, 1.0]]],
    piezas: [
      [/lambert5/, null], [/rezzin/, 'goma'], [/\|rim__8|bolts/, 'metal'], [/redcol/, (t) => (t.suelta.tris === 320 ? 'metal' : 'amarillo'), 3],
      [/lens__1/, (t) => (t.c[2] < 0 ? null : t.c[1] > 0.88 && Math.abs(t.c[0]) < 0.6 ? 'negro' : 'pilotos')], [/light__2/, 'faros'], [/blinn12/, 'freno'], [/glass__1/, 'cristal'],
      [/Orange/, 'pintura', 0.8], [/trim__8/, 'metal', 1, (t) => t.suelta.tris === 4800], [/trim__8/, 'pintura', 1, (t) => Math.abs(t.c[0]) < 0.04 && t.c[1] > 0.46 && t.c[1] < 0.52 && t.c[2] < -2.2], // el escudo queda liso
      [/./, 'negro'],
    ],
    copyright: 'Basado en «Lamborghini Huracan 3D Model» de AshotHovsepyan (sketchfab.com/20arch05), versión de ItaStudio (github.com/simonsmh/ItaStudio), CC BY 4.0. Modificado: aligerado, sin emblemas y adaptado.',
  },
};
