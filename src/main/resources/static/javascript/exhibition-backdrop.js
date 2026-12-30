/* 展示页背景：蓝色圆点网格，每个点的边缘在锐利和柔焦之间缓慢流动。
 * 约 30 帧；页面在后台或背景被内容盖住时停止绘制；
 * 系统设为「减少动态效果」时只画一帧；没有 WebGL 时保留 CSS 里的静态圆点。 */
const canvas = document.querySelector("[data-backdrop]");
const sheet = document.querySelector("#exhibition");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const FRAME = 1000 / 30;
const MAX_PIXELS = 1.6e6;

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";
const FRAGMENT = `
precision highp float;
uniform vec2 size;    // 画布，CSS 像素
uniform float ratio;  // 画布像素 / CSS 像素
uniform float cell;   // 圆点间距，CSS 像素
uniform float time;

float hash(vec2 v) {
  v = fract(v * vec2(123.34, 456.21));
  v += dot(v, v + 45.32);
  return fract(v.x * v.y);
}
float softness(vec2 id) {
  float wave = sin(time * .24 + hash(id + 7.) * 6.2832 + dot(id, vec2(.7, -.45)));
  return smoothstep(-.75, .85, wave);
}
void main() {
  vec2 css = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  vec2 g = vec2((css.x - size.x * .5) / cell + .5, css.y / cell);
  vec2 home = floor(g);
  float gap = 1., glow = 0., weight = 0.;
  vec3 ink = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = home + vec2(float(x), float(y));
    vec2 q = g - id - .5;
    float d = length(q), s = softness(id);
    float blur = mix(1.1 / cell, .17, s);
    float cover = 1. - smoothstep(.492 - blur, .492 + blur * .62, d);
    vec3 tone = mix(vec3(.112, .300, .735), vec3(.140, .350, .880), s);
    tone *= 1. - .07 * smoothstep(-.3, .5, q.x - q.y) * (1. - s);
    ink += tone * (cover + 1e-4);
    weight += cover + 1e-4;
    gap *= 1. - cover;
    glow += s * smoothstep(1.0, .45, d);
  }
  vec3 paper = mix(vec3(.875, .905, .970), vec3(.975, .988, 1.), clamp(glow * .75, 0., 1.));
  float cover = 1. - gap;
  vec3 color = mix(paper, ink / weight, cover);
  color = mix(color, vec3(.694, .847, 1.), .22 * smoothstep(0., .3, cover) * smoothstep(.75, .3, cover));
  vec2 speck = floor(css / 1.35);
  color += (hash(speck) + hash(speck + 31.7) - 1.) * .062;
  gl_FragColor = vec4(color, 1.);
}`;

function build(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  return Object.fromEntries(
    ["size", "ratio", "cell", "time"].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
}

function start() {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  let uniforms = build(gl);
  if (!uniforms) return;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let sidesVisible = true;

  const draw = () => {
    gl.uniform1f(uniforms.time, clock / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !uniforms) return;
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.size, width, height);
    gl.uniform1f(uniforms.ratio, canvas.width / width);
    // 与 club-exhibition.css 里的 --dot 一致，脚本加载前后圆点位置不变
    gl.uniform1f(uniforms.cell, Math.min(380, Math.max(150, width * 0.19)));
    sidesVisible = sheet.getBoundingClientRect().left >= 24;
    draw();
    update();
  };
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const passed = now - last;
    if (passed < FRAME - 4) return;
    clock += Math.min(passed, 100);
    last = now;
    draw();
  };
  const update = () => {
    const run = uniforms && !still.matches && !document.hidden && sidesVisible;
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener("visibilitychange", update);
  still.addEventListener("change", update);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    uniforms = null;
    update();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    uniforms = build(gl);
    resize();
  });
}

if (canvas && sheet) start();
