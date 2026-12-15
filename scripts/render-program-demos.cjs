const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('../frontend/node_modules/playwright');

const destination = join(__dirname, '..', 'frontend', 'public', 'course-demos');
const demos = [
  ['ai-explorers', 'AI Explorers', 'Entrena un clasificador', '#b1f7c8', ['Muestra un objeto', 'El modelo compara los ejemplos', 'Comprueba la clasificación']],
  ['python-game-lab', 'Python Game Lab', 'Programa un juego en 2D', '#a5ddff', ['Controla el personaje', 'Recoge monedas y suma puntos', 'Gana al reunir las monedas']],
  ['web-creators-ai', 'Web Creators AI', 'Diseña una web adaptable', '#ffcc9b', ['Diseña para escritorio', 'Prueba la misma web en un celular', 'El contenido se ajusta al ancho']],
  ['robotech-lab', 'RoboTech Lab', 'Simula una casa inteligente', '#a2f0eb', ['Los sensores leen el entorno', 'Al oscurecer se enciende la luz', 'La puerta activa la alarma']],
  ['roblox-game-developer', 'Roblox Game Developer', 'Construye un circuito en 3D', '#dfc3ff', ['Diseña el recorrido', 'Recoge monedas en el camino', 'Guarda un punto de control']],
];

async function render() {
  mkdirSync(destination, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    for (const [file, name, title, color, steps] of demos) {
      const result = await page.evaluate(async ({ file, name, title, color, steps }) => {
        const width = 720;
        const height = 1280;
        const duration = 8_400;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const c = canvas.getContext('2d');
        const format = ['video/mp4;codecs=avc1.42001f', 'video/mp4']
          .find(type => MediaRecorder.isTypeSupported(type));
        if (!format) throw new Error('El navegador no puede exportar MP4');

        function box(x, y, w, h, fill, radius = 14) {
          c.fillStyle = fill;
          c.beginPath();
          c.roundRect(x, y, w, h, radius);
          c.fill();
        }
        function circle(x, y, radius, fill) {
          c.fillStyle = fill;
          c.beginPath();
          c.arc(x, y, radius, 0, Math.PI * 2);
          c.fill();
        }
        function text(value, x, y, size, fill = '#f7fbff', weight = 600) {
          c.font = `${weight} ${size}px system-ui, sans-serif`;
          c.fillStyle = fill;
          c.fillText(value, x, y, 610);
        }
        function line(points, stroke, thickness) {
          c.beginPath();
          points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
          c.lineWidth = thickness;
          c.lineJoin = 'round';
          c.lineCap = 'round';
          c.strokeStyle = stroke;
          c.stroke();
        }

        function draw(ms) {
          const progress = Math.min(ms / duration, 1);
          const phase = Math.min(Math.floor(progress * 3), 2);
          const sky = c.createLinearGradient(0, 0, width, height);
          sky.addColorStop(0, '#183655');
          sky.addColorStop(1, '#091522');
          c.fillStyle = sky;
          c.fillRect(0, 0, width, height);
          text('V&M ACADEMY', 56, 174, 29, color, 750);
          text(name, 56, 249, 54, '#ffffff', 780);
          text(title, 56, 305, 33, '#c5d8e9');
          box(48, 372, 605, 480, '#102a43', 25);
          box(72, 396, 557, 432, '#0b1d30', 16);

          if (file === 'ai-explorers') {
            box(98, 456, 214, 290, '#203a4a');
            circle(181, 577, 48, '#80d584');
            circle(227, 577, 48, '#80d584');
            circle(205, 612, 57, '#73c87d');
            line([[206, 551], [212, 525], [225, 512]], '#755842', 9);
            box(226, 514, 39, 15, '#addf83');
            text('Imagen de prueba', 111, 709, 22, '#c5d8e9');
            text('Resultado del modelo', 337, 498, 22, color);
            const apple = Math.round(51 + 46 * Math.min(progress * 2.2, 1));
            text(`Manzana ${apple}%`, 337, 564, 26);
            box(337, 586, 248, 16, '#294960');
            box(337, 586, apple * 2.48, 16, color);
            text(`Naranja ${100 - apple}%`, 337, 667, 25, '#c5d8e9');
            box(337, 688, 248, 16, '#294960');
            box(337, 688, (100 - apple) * 2.48, 16, '#ffc988');
          } else if (file === 'python-game-lab') {
            text(`PUNTOS  ${10 * Math.floor(progress * 4)}`, 103, 447, 25, color);
            text('VIDAS  3', 460, 447, 25, '#ffd5bd');
            box(92, 477, 516, 300, '#174560');
            for (let i = 0; i < 7; i++) box(94 + 72 * i, 733 - (i % 3) * 16, 73, 45, i % 2 ? '#2c8c7d' : '#3ba58a', 3);
            for (let i = 0; i < 4; i++) {
              if (progress < (i + 1) / 4) {
                circle(216 + i * 96, 625 - (i % 3) * 24, 17, '#ffc961');
                circle(216 + i * 96, 625 - (i % 3) * 24, 9, '#ed9a3d');
              }
            }
            const x = 108 + 424 * progress;
            const y = 690 - 103 * Math.abs(Math.sin(progress * 4 * Math.PI));
            box(x, y, 43, 45, '#86e5ff', 5);
            box(x + 28, y + 9, 7, 7, '#0d2841', 2);
          } else if (file === 'web-creators-ai') {
            const factor = Math.max(0, Math.min((progress - 0.24) / 0.42, 1));
            const w = 510 - factor * 230;
            const x = (720 - w) / 2;
            box(x, 443, w, 343, '#f6f6ed', 15);
            box(x, 443, w, 33, '#879db5', 10);
            [0, 1, 2].forEach(i => circle(x + 16 + i * 16, 459, 4, '#e5edf3'));
            box(x + 16, 491, w - 32, 109, '#c9e8cf');
            text('Explora la naturaleza', x + 24, 535, factor > 0.6 ? 17 : 24, '#173f3d');
            box(x + 24, 557, 98, 21, '#3b765a');
            for (let i = 0; i < 3; i++) {
              const stacked = factor > 0.55;
              const startX = stacked ? x + 16 : x + 16 + i * ((w - 28) / 3);
              const startY = stacked ? 611 + i * 52 : 614;
              box(startX, startY, stacked ? w - 32 : (w - 39) / 3, stacked ? 43 : 119, ['#f6d99f', '#b6d8d3', '#e8b6a1'][i]);
              box(startX + 10, startY + 14, stacked ? 92 : 69, 7, '#445d66');
            }
          } else if (file === 'robotech-lab') {
            const dark = phase > 0;
            const alarm = phase === 2;
            box(92, 448, 513, 298, dark ? '#112e51' : '#2d7791');
            circle(146, 497, 25, dark ? '#d4e5f4' : '#ffd488');
            box(214, 560, 270, 172, '#b0d9cc', 7);
            line([[185, 564], [349, 483], [512, 564]], '#82cbc1', 15);
            box(325, 621, 61, 108, alarm ? '#284863' : '#407587', 3);
            box(244, 601, 51, 48, dark ? '#ffe18d' : '#506f82', 3);
            box(410, 601, 44, 38, dark ? '#ffe18d' : '#506f82', 3);
            circle(482, 555, 12, alarm ? '#ff717f' : '#637a85');
            if (alarm) circle(482, 555, 6, '#ffe3d3');
            text(dark ? 'LUZ ENCENDIDA' : 'LUZ APAGADA', 110, 790, 22, color);
            text(alarm ? 'ALARMA ACTIVA' : 'PUERTA CERRADA', 376, 790, 22, alarm ? '#ff9ea7' : '#c5d8e9');
          } else {
            text('PUNTOS ' + 10 * Math.floor(progress * 4), 110, 454, 24, color);
            for (let i = 0; i < 5; i++) {
              const x = 130 + 89 * i;
              const y = 727 - i * 47;
              c.beginPath();
              c.moveTo(x, y);
              c.lineTo(x + 100, y - 26);
              c.lineTo(x + 145, y + 3);
              c.lineTo(x + 45, y + 32);
              c.closePath();
              c.fillStyle = ['#3a84b4', '#53c2aa', '#9279c6', '#417eb1', '#5dccac'][i];
              c.fill();
              line([[x + 45, y + 35], [x + 144, y + 7]], '#316285', 7);
              if (i > 0 && progress < i / 4) circle(x + 74, y - 17, 12, '#ffd371');
            }
            box(165 + 339 * progress, 684 - 187 * progress - 34 * Math.abs(Math.sin(progress * 4 * Math.PI)), 31, 37, '#f5e5ff', 6);
            if (phase === 2) text('PUNTO DE CONTROL', 350, 767, 24, color);
          }

          text(steps[phase], 56, 946, 32);
          box(56, 974, 540, 5, '#30455a', 2);
          if (progress > 0) box(56, 974, 540 * progress, 5, color, 2);
          text('Solicita información en el enlace del perfil', 56, 1075, 26, color, 650);
        }

        draw(0);
        const poster = canvas.toDataURL('image/webp', 0.87).split(',')[1];
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 1_800_000 });
        const chunks = [];
        const output = new Promise((resolve, reject) => {
          recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
          recorder.onerror = reject;
          recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }));
        });
        recorder.start();
        const started = performance.now();
        await new Promise(resolve => {
          function tick(now) {
            const elapsed = now - started;
            draw(elapsed);
            if (elapsed < duration) requestAnimationFrame(tick);
            else resolve();
          }
          requestAnimationFrame(tick);
        });
        recorder.stop();
        const video = await output;
        stream.getTracks().forEach(track => track.stop());
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(video);
        });
        return { data, poster };
      }, { file, name, title, color, steps });
      writeFileSync(join(destination, file + '.mp4'), Buffer.from(result.data, 'base64'));
      writeFileSync(join(destination, file + '.webp'), Buffer.from(result.poster, 'base64'));
      console.log(file);
    }
  } finally {
    await browser.close();
  }
}

render().catch(error => { console.error(error); process.exitCode = 1; });
