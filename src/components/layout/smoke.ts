// The Hextech smoke behind the pages, drawn live: thin sheets of blue light drifting up to the
// right over the dark, like silk under water, brightest where they fold.
// Drawn small and 30 times a second, so that weak graphics cards carry it too.

const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float time;
// A theme's colour for the light; all 0: the smoke's own blue.
uniform vec3 tint;
out vec4 colour;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  // Smooth to the second derivative: the folds would show the grid's lines otherwise.
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
float cloud(vec2 p) {
  float v = 0.55 * noise(p);
  p = TURN * p * 2.03 + 7.1;
  v += 0.29 * noise(p);
  p = TURN * p * 2.01 + 3.7;
  return v + 0.16 * noise(p);
}

/**
 * A sheet of silk seen from its side: threads next to each other, each a slow wave a little
 * different from the last. Where the sheet folds back its threads crowd together and shine.
 */
float silk(vec2 p, float t, float seed) {
  const int THREADS = 16;
  float x = p.x;
  float lit = 0.0;
  for (int i = 0; i < THREADS; i++) {
    float s = float(i) / float(THREADS - 1);
    float a = x * 1.7 + s * 2.6 + t * 1.10 + seed;
    float b = x * 3.1 - s * 3.7 - t * 0.83 + seed * 2.3;
    float c = x * 5.3 + s * 6.1 + t * 1.37 + seed * 4.1;
    float y = 0.21 * sin(a) + 0.095 * sin(b) + 0.030 * sin(c) + (s - 0.5) * 0.30;
    // How far the next thread is: each is as wide as its gap, so no single one shows.
    float gap = abs(0.21 * 2.6 * cos(a) - 0.095 * 3.7 * cos(b) + 0.030 * 6.1 * cos(c) + 0.30) / float(THREADS - 1);
    float wide = gap * 1.15 + 0.0032;
    float d = (p.y - y) / wide;
    // The sheet's own ends fade out.
    lit += exp(-d * d) / wide * smoothstep(0.0, 0.25, s) * smoothstep(1.0, 0.75, s);
  }
  return lit / float(THREADS);
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = (uv - 0.5) * vec2(size.x / size.y, 1.0);
  float t = time * 0.105;
  // Along the drift: up to the right.
  vec2 q = mat2(0.866, -0.5, 0.5, 0.866) * p;
  float haze = cloud(q * vec2(0.9, 1.7) + vec2(-t * 0.5, t * 0.2) + 20.0);
  float patches = smoothstep(0.30, 0.72, cloud(q * vec2(1.3, 2.4) + vec2(-t * 0.8, 9.0)));
  // The threads themselves bend a little with the haze.
  vec2 bent = q + 0.10 * (vec2(haze, patches) - 0.5);
  float high = silk(bent - vec2(0.0, 0.27), t, 1.7);
  float middle = silk(bent + vec2(0.0, 0.10), t * 0.85 + 40.0, 5.1);
  float low = silk((bent + vec2(0.0, 0.46)) * 1.15, t * 0.7 + 90.0, 9.4);
  // Wisps: a smaller, thinner sheet drawn out along the drift.
  float wisps = silk((bent + vec2(-0.3, -0.03)) * vec2(1.5, 2.6), t * 1.2 + 160.0, 3.3);
  // A faint light from below, a little right of the middle, as in the client's.
  vec2 lamp = (p - vec2(0.12, -0.56)) * vec2(1.7, 2.3);
  float below = exp(-dot(lamp, lamp));

  vec3 c = vec3(0.001, 0.024, 0.050);
  c += vec3(0.000, 0.024, 0.042) * smoothstep(0.35, 0.8, haze);
  c += vec3(0.004, 0.066, 0.092) * below * (0.55 + 0.45 * haze);
  float threads = high * (0.25 + 0.75 * patches) + middle * (0.95 - 0.7 * patches) + low * (0.3 + 0.5 * haze) + wisps * 0.42 * patches;
  // The crowded threads must not burn out.
  threads = threads / (1.0 + threads * 0.055);
  c += vec3(0.0006, 0.0112, 0.0178) * threads;
  if (tint != vec3(0.0)) c = tint * dot(c, vec3(0.3, 0.8, 0.6));
  // Half a step of noise in every colour, or the dark slopes show their bands.
  float grain = fract(time);
  c += (vec3(hash(gl_FragCoord.xy + grain), hash(gl_FragCoord.yx + 3.1 + grain), hash(gl_FragCoord.xy + 7.7 + grain)) - 0.5) / 160.0;
  colour = vec4(c, 1.0);
}`;

/** Screen pixels per drawn pixel: smoke has no detail that would miss them. */
const COARSE = 2.4;
/** Drawn no wider than this: it only gets costlier. */
const WIDEST = 560;
const FRAME_MS = 1000 / 30;

/** Draws the smoke in `canvas` until the returned function is called; null where the graphics card can't. */
export function drawSmoke(canvas: HTMLCanvasElement, onFirst: () => void, tint: () => readonly number[] | null = () => null, startAt = Math.random() * 2000): (() => void) | null {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  // Asked how compiling went, the graphics process stops until it is done, and with it every animation in the
  // window: the client's loading screen stood still for 0.1 s twice (traced). So it is asked only once it is done.
  const later = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  let program: WebGLProgram | null = null;
  const start = (): boolean => {
    program = gl.createProgram();
    if (!program) return false;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return false;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return true;
  };
  /** What the frames need, once the program is compiled; null until then, and for good where it couldn't be. */
  const ready = () => {
    if (!program || (later && !gl.getProgramParameter(program, later.COMPLETION_STATUS_KHR))) return null;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      program = null;
      return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    // One triangle over the whole canvas.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    return { size: gl.getUniformLocation(program, "size"), time: gl.getUniformLocation(program, "time"), tint: gl.getUniformLocation(program, "tint") };
  };
  let uniforms: ReturnType<typeof ready> = null;
  if (!start()) return null;

  let time = startAt;
  let last = 0;
  let first = true;
  let frame = 0;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    // A few ms early counts, or a 60 Hz screen would get every third frame.
    if (now - last < FRAME_MS - 4) return;
    uniforms ??= ready();
    if (!uniforms) return;
    // Hidden, nothing asks for frames; it goes on from where it was.
    time += Math.min(now - last, 100) / 1000;
    last = now;
    const ratio = Math.min((window.devicePixelRatio || 1) / COARSE, WIDEST / Math.max(1, canvas.clientWidth));
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(uniforms.size, width, height);
    gl.uniform1f(uniforms.time, time);
    const [r = 0, g = 0, b = 0] = tint() ?? [];
    gl.uniform3f(uniforms.tint, r, g, b);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (first) onFirst();
    first = false;
  };
  // The graphics card was taken away (its driver restarted): drawn again once it is back.
  const onLost = (e: Event) => {
    e.preventDefault();
    uniforms = null;
    program = null;
  };
  const onRestored = () => {
    start();
    canvas.width = 0;
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
  };
}
