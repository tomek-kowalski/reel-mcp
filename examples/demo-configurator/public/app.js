// Deterministic WebGL cabinet configurator (no external libraries, no network requests,
// no time-based animation except easing towards user-chosen targets).
(function () {
  'use strict';
  const canvas = document.getElementById('view');
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) {
    document.getElementById('stage').textContent = 'WebGL is not available';
    return;
  }

  const MATERIALS = { oak: [0.78, 0.63, 0.42], walnut: [0.42, 0.27, 0.16], white: [0.93, 0.93, 0.91], sage: [0.56, 0.65, 0.54] };
  const state = { material: 'oak', width: 80, doorOpen: false, shelf: false, yaw: -0.55, pitch: 0.28, door: 0, shelfT: 0, color: MATERIALS.oak.slice(), widthT: 80 };

  // ---- shaders ----
  const vs = `attribute vec3 p; attribute vec3 n; uniform mat4 mvp; uniform mat4 model; varying vec3 vn; void main(){ vn = mat3(model) * n; gl_Position = mvp * vec4(p,1.0); }`;
  const fs = `precision mediump float; varying vec3 vn; uniform vec3 color; void main(){ vec3 l = normalize(vec3(0.4,0.8,0.6)); float d = max(dot(normalize(vn), l), 0.0); gl_FragColor = vec4(color * (0.38 + 0.68 * d), 1.0); }`;
  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  // ---- unit cube (centered) ----
  const faces = [
    [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
    [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
    [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
    [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
    [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  ];
  const pos = [], nor = [], idx = [];
  faces.forEach(([n, vs4], f) => {
    vs4.forEach((v) => { pos.push(v[0] * 0.5, v[1] * 0.5, v[2] * 0.5); nor.push(...n); });
    idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  function buffer(data, attr) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, attr);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  }
  buffer(pos, 'p');
  buffer(nor, 'n');
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const uMvp = gl.getUniformLocation(prog, 'mvp');
  const uModel = gl.getUniformLocation(prog, 'model');
  const uColor = gl.getUniformLocation(prog, 'color');

  // ---- matrices (column-major) ----
  const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function mul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  }
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const S = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const RY = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
  const RX = (a) => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  }

  function box(view, model, color) {
    gl.uniformMatrix4fv(uMvp, false, mul(view, model));
    gl.uniformMatrix4fv(uModel, false, model);
    gl.uniform3fv(uColor, color);
    gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  let frames = 0;
  function draw() {
    resize();
    // Ease towards targets (driven by user input only).
    const k = 0.18;
    state.door += ((state.doorOpen ? 1 : 0) - state.door) * k;
    state.shelfT += ((state.shelf ? 1 : 0) - state.shelfT) * k;
    state.widthT += (state.width - state.widthT) * k;
    const target = MATERIALS[state.material];
    for (let i = 0; i < 3; i++) state.color[i] += (target[i] - state.color[i]) * k;

    gl.clearColor(0.957, 0.945, 0.925, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const view = mul(perspective(0.75, canvas.width / canvas.height, 0.1, 50), mul(T(0, -0.15, -4.4), mul(RX(state.pitch), RY(state.yaw))));
    const W = state.widthT / 80; // 80 cm = 1 unit
    const H = 1.6, D = 0.6, t = 0.04;
    const c = state.color;
    const dark = c.map((v) => v * 0.72);
    box(view, mul(T(0, -H / 2 - 0.02, 0), S(W + 0.1, 0.04, D + 0.1)), [0.78, 0.76, 0.72]); // floor plate
    box(view, mul(T(-W / 2 + t / 2, 0, 0), S(t, H, D)), c); // left side
    box(view, mul(T(W / 2 - t / 2, 0, 0), S(t, H, D)), c); // right side
    box(view, mul(T(0, H / 2 - t / 2, 0), S(W, t, D)), c); // top
    box(view, mul(T(0, -H / 2 + t / 2, 0), S(W, t, D)), c); // bottom
    box(view, mul(T(0, 0, -D / 2 + 0.01), S(W, H, 0.02)), dark); // back
    box(view, mul(T(0, 0.15, 0), S(W - 2 * t, t * 0.8, D - 0.04)), c); // fixed shelf
    if (state.shelfT > 0.01) box(view, mul(T(0, -0.4, (1 - state.shelfT) * 0.9), S(W - 2 * t, t * 0.8, D - 0.04)), c);
    // Door hinged on the left edge.
    const angle = -state.door * 1.9;
    box(view, mul(T(-W / 2, 0, D / 2), mul(RY(angle), mul(T(W / 2, 0, t / 2), S(W, H - 0.02, t)))), c.map((v) => Math.min(1, v * 1.06)));
    box(view, mul(T(-W / 2, 0, D / 2), mul(RY(angle), mul(T(W - 0.12, 0.1, t + 0.02), S(0.03, 0.28, 0.03)))), [0.15, 0.15, 0.15]); // handle
    frames++;
    if (frames === 3) window.__APP_READY__ = true;
    requestAnimationFrame(draw);
  }

  function updatePrice() {
    const base = 120 + (state.width - 40) * 2.5 + (state.shelf ? 35 : 0) + (state.material === 'walnut' ? 60 : 0);
    document.getElementById('price').textContent = `${base.toFixed(0)} € (demo)`;
  }

  // ---- interaction ----
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    state.yaw = drag.yaw + (e.clientX - drag.x) * 0.007; // ≈ 2.5 px per degree
    state.pitch = Math.max(-0.2, Math.min(0.9, drag.pitch + (e.clientY - drag.y) * 0.005));
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  document.querySelectorAll('.swatch').forEach((b) =>
    b.addEventListener('click', () => {
      state.material = b.dataset.material;
      document.querySelectorAll('.swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      document.getElementById('material-name').textContent = b.dataset.name;
      updatePrice();
    }),
  );
  document.getElementById('width').addEventListener('input', (e) => {
    state.width = Number(e.target.value);
    document.getElementById('width-value').textContent = `${state.width} cm`;
    updatePrice();
  });
  document.getElementById('door').addEventListener('click', (e) => {
    state.doorOpen = !state.doorOpen;
    e.currentTarget.setAttribute('aria-pressed', String(state.doorOpen));
    e.currentTarget.textContent = state.doorOpen ? 'Close door' : 'Open door';
  });
  document.getElementById('module').addEventListener('click', (e) => {
    state.shelf = !state.shelf;
    e.currentTarget.setAttribute('aria-pressed', String(state.shelf));
    e.currentTarget.textContent = state.shelf ? 'Remove shelf' : 'Add shelf';
    updatePrice();
  });
  updatePrice();
  requestAnimationFrame(draw);
})();
