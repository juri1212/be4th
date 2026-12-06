// Paints the Stelvio in WebGL 2, stroke by stroke. Each stroke is drawn into two targets, the paint's colour and its
// height, and a lighting pass turns the height into relief. Finished strokes are kept in one pair of targets; the
// strokes still going on are drawn over a copy of it every frame. Every stroke is a function of time, so going back
// means painting the canvas again from blank, which takes a frame.
import { CANVAS, DURATION, STEP, compose, progress, stepAt, toolAt, viewAt, type PaintStroke, type Stroke, type ToolPose, type View } from './composition';
import { SPRITES, drawAtlas } from './miniatures';
import { COPY_FS, LIGHT_FS, QUAD_VS, SPRITE_FS, SPRITE_VS, STROKE_FS, STROKE_VS } from './shaders';

export interface PaintingState {
  playing: boolean;
}

export interface PaintingEvents {
  onTime(time: number, step: number): void;
  onState(state: PaintingState): void;
}

export interface PaintingOptions {
  // The tools to move over the canvas while it is painted. Without them the paint goes on by itself.
  tools?: SVGSVGElement;
  // Keeps the whole canvas in view, rather than going in close for the figures.
  whole?: boolean;
}

export interface Painting {
  readonly seed: number;
  readonly duration: number;
  play(): void;
  pause(): void;
  seek(time: number): void;
  // The canvas as it is now, as a PNG.
  snapshot(): Promise<Blob>;
  dispose(): void;
}

// The most pixels the canvas is drawn with along its long side.
const MAX_PIXELS = 2400;
// The primed canvas, before any paint.
const PRIMER = [0.945, 0.937, 0.91, 0] as const;
// Each stroke's mesh reaches this far past its centreline, in half-widths, to leave room for the torn edges.
const REACH = 1.25;
// Floats per vertex of a stroke's mesh.
const FLOATS = 5;

interface Target {
  framebuffer: WebGLFramebuffer;
  color: WebGLTexture;
  height: WebGLTexture;
}

interface Mesh {
  first: number;
  count: number;
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed to compile');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program failed to link');
  const locations = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  };
  return { program, at };
}

// A triangle strip along the stroke, a little past both ends for the rounded start and the paint heaped at the end.
// Each vertex has its position, its distance along the stroke and across it, and the stroke's half-width there.
function strokeVertices(stroke: PaintStroke): number[] {
  const { points, widths } = stroke;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const direction = (a: readonly [number, number], b: readonly [number, number]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const size = Math.hypot(dx, dy) || 1;
    return [dx / size, dy / size] as const;
  };
  const startDirection = direction(first, points[1]!);
  const endDirection = direction(points[points.length - 2]!, last);
  const startWidth = widths[0]!;
  const endWidth = widths[widths.length - 1]!;
  const line: { x: number; y: number; s: number; w: number }[] = [];
  for (let i = Math.ceil((startWidth * 0.6 + 4) / STEP); i >= 1; i--) {
    line.push({ x: first[0] - startDirection[0] * i * STEP, y: first[1] - startDirection[1] * i * STEP, s: -i * STEP, w: startWidth });
  }
  let s = 0;
  points.forEach((point, index) => {
    if (index > 0) s += Math.hypot(point[0] - points[index - 1]![0], point[1] - points[index - 1]![1]);
    line.push({ x: point[0], y: point[1], s, w: widths[index]! });
  });
  for (let i = 1; i <= Math.ceil((endWidth * 0.6 + 4) / STEP); i++) {
    line.push({ x: last[0] + endDirection[0] * i * STEP, y: last[1] + endDirection[1] * i * STEP, s: s + i * STEP, w: endWidth });
  }

  // How far round the line turns between each point and the next, signed towards the +REACH side.
  const turns = line.map((point, index) => {
    const previous = line[Math.max(0, index - 1)]!;
    const next = line[Math.min(line.length - 1, index + 1)]!;
    const [ax, ay] = direction([previous.x, previous.y], [point.x, point.y]);
    const [bx, by] = direction([point.x, point.y], [next.x, next.y]);
    return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  });

  const out: number[] = [];
  line.forEach((point, index) => {
    const previous = line[Math.max(0, index - 1)]!;
    const next = line[Math.min(line.length - 1, index + 1)]!;
    const [tx, ty] = direction([previous.x, previous.y], [next.x, next.y]);
    // A wall's face hangs straight down the canvas, its top on the -REACH side.
    if (stroke.stones) {
      const ny = point.w * REACH;
      out.push(point.x, point.y + ny, point.s, REACH, point.w, point.x, point.y - ny, point.s, -REACH, point.w);
      return;
    }
    // On the inside of a bend tighter than the mesh is wide, its edge would fold back over itself: it stops short of
    // the middle of the bend instead.
    let turn = 0;
    for (let k = -2; k <= 2; k++) turn += turns[Math.min(line.length - 1, Math.max(0, index + k))]!;
    const radius = Math.abs(turn) > 1e-4 ? (STEP * 5) / Math.abs(turn) : Infinity;
    const inner = Math.min(REACH, (radius * 0.9) / point.w);
    const [plus, minus] = turn > 0 ? [inner, REACH] : [REACH, inner];
    const [nx, ny] = [-ty * point.w, tx * point.w];
    out.push(point.x + nx * plus, point.y + ny * plus, point.s, plus, point.w, point.x - nx * minus, point.y - ny * minus, point.s, -minus, point.w);
  });
  return out;
}

const sameView = (a: View | null, b: View) => a !== null && a.x === b.x && a.y === b.y && a.zoom === b.zoom;

const WHOLE: View = { x: CANVAS.width / 2, y: CANVAS.height / 2, zoom: 1 };

const TOOL_SYMBOL: Record<ToolPose['tool'], string> = { pencil: 'pencil', knife: 'knife', paver: 'paver', liner: 'detail', detail: 'detail' };

const viewUniform = (view: View) => [view.x, view.y, CANVAS.width / 2 / view.zoom, CANVAS.height / 2 / view.zoom] as const;

// The painter's tools over the canvas, drawn in SVG in the canvas's own units: where they are at `now()`, for the
// part of the canvas in view.
function toolsOver(tools: SVGSVGElement, strokes: Stroke[], now: () => number) {
  const toolUse = tools.querySelector<SVGUseElement>('[data-tool]')!;
  const shadowUse = tools.querySelector<SVGUseElement>('[data-shadow]')!;
  const [rollerShadow, paverShadow] = [...tools.querySelectorAll<SVGUseElement>('[data-vehicle-shadow]')];
  const [rollerUse, paverUse] = [...tools.querySelectorAll<SVGUseElement>('[data-vehicle]')];
  const vehicles = [rollerShadow!, paverShadow!, rollerUse!, paverUse!];
  const paintMarks = [...tools.querySelectorAll<SVGElement>('[data-paint]')];
  let shownColor = '';
  let shownView: View | null = null;

  const show = (elements: SVGElement[], shown: boolean) => elements.forEach((element) => (element.style.display = shown ? '' : 'none'));
  const degrees = (radians: number) => (radians * 180) / Math.PI;

  // The paver and the roller sit on the canvas, so their shadows fall close by.
  function placeVehicles(pose: ToolPose) {
    const scale = `scale(${pose.size})`;
    const drop = 0.9 + pose.size * 0.06;
    const paver = `rotate(${degrees(pose.angle)}) ${scale}`;
    paverUse!.setAttribute('transform', `translate(${pose.x} ${pose.y}) ${paver}`);
    paverShadow!.setAttribute('transform', `translate(${pose.x + drop} ${pose.y + drop * 1.1}) ${paver}`);
    const roller = pose.roller!;
    const rolling = `rotate(${degrees(roller.angle)}) ${scale}`;
    rollerUse!.setAttribute('transform', `translate(${roller.x} ${roller.y}) ${rolling}`);
    rollerShadow!.setAttribute('transform', `translate(${roller.x + drop} ${roller.y + drop * 1.1}) ${rolling}`);
  }

  function placeTool(view: View) {
    if (!sameView(shownView, view)) {
      const [x, y, halfWidth, halfHeight] = viewUniform(view);
      tools.setAttribute('viewBox', `${x - halfWidth} ${y - halfHeight} ${halfWidth * 2} ${halfHeight * 2}`);
      shownView = view;
    }
    const pose = toolAt(strokes, now());
    const paving = pose?.tool === 'paver';
    show(vehicles, paving);
    show([toolUse, shadowUse], pose !== null && !paving);
    if (!pose) return;
    const color = `rgb(${pose.color.map((value) => Math.round(value * 255)).join(' ')})`;
    if (color !== shownColor) {
      paintMarks.forEach((mark) => (mark.style.fill = color));
      shownColor = color;
    }
    if (paving) {
      placeVehicles(pose);
      return;
    }
    const href = `#stelvio-${TOOL_SYMBOL[pose.tool]}`;
    if (toolUse.getAttribute('href') !== href) {
      toolUse.setAttribute('href', href);
      shadowUse.setAttribute('href', href);
    }
    // The knife turns with the stroke; the pencil and the fine brush stay at the angle the hand holds them.
    const turns = pose.tool === 'knife';
    const size = turns ? pose.size : 1;
    const grow = 1 + pose.lift * 0.08;
    const shape = turns ? `rotate(${degrees(pose.angle)}) scale(${size * grow} ${(pose.flip ? -1 : 1) * size * grow})` : `scale(${grow})`;
    const drop = 1.5 + pose.lift * 10 + (turns ? size * 0.05 : 2);
    toolUse.setAttribute('transform', `translate(${pose.x} ${pose.y}) ${shape}`);
    shadowUse.setAttribute('transform', `translate(${pose.x + drop} ${pose.y + drop * 1.1}) ${shape}`);
    shadowUse.style.opacity = String(0.34 - pose.lift * 0.12);
  }

  return placeTool;
}

// Paints the painting `compose` makes from `seed`.
export function createPainting(canvas: HTMLCanvasElement, seed: number, events: PaintingEvents, { tools, whole = false }: PaintingOptions = {}): Painting {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');
  // Heights want a float target. Where there isn't one, they are scaled into 8 bits, which shows a little banding.
  const floatHeight = gl.getExtension('EXT_color_buffer_float') !== null;
  const heightScale = floatHeight ? 1 : 1 / 16;

  const strokeProgram = compile(gl, STROKE_VS, STROKE_FS);
  const spriteProgram = compile(gl, SPRITE_VS, SPRITE_FS);
  const copyProgram = compile(gl, QUAD_VS, COPY_FS);
  const lightProgram = compile(gl, QUAD_VS, LIGHT_FS);

  const strokes = compose(seed);
  // Finished strokes go into the kept targets in the order they finish.
  const order = [...strokes].sort((a, b) => a.end - b.end);

  // Every stroke's mesh in one buffer.
  const meshes = new Map<Stroke, Mesh>();
  const vertices: number[] = [];
  for (const stroke of strokes) {
    if (stroke.type !== 'paint') continue;
    const data = strokeVertices(stroke);
    meshes.set(stroke, { first: vertices.length / FLOATS, count: data.length / FLOATS });
    for (const value of data) vertices.push(value);
  }
  const strokeArray = gl.createVertexArray();
  gl.bindVertexArray(strokeArray);
  const strokeBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, strokeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, FLOATS * 4, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FLOATS * 4, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, FLOATS * 4, 16);

  const quadArray = gl.createVertexArray();
  gl.bindVertexArray(quadArray);
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawAtlas());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  function texture(width: number, height: number, internal: number, format: number, type: number) {
    const handle = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, handle);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return handle;
  }

  function target(width: number, height: number): Target {
    const color = texture(width, height, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE);
    const relief = floatHeight ? texture(width, height, gl!.R16F, gl!.RED, gl!.HALF_FLOAT) : texture(width, height, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE);
    const framebuffer = gl!.createFramebuffer();
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, framebuffer);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, color, 0);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT1, gl!.TEXTURE_2D, relief, 0);
    gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
    if (gl!.checkFramebufferStatus(gl!.FRAMEBUFFER) !== gl!.FRAMEBUFFER_COMPLETE) throw new Error('The painting’s framebuffer is incomplete');
    return { framebuffer, color, height: relief };
  }

  function release(target: Target | null) {
    if (!target) return;
    gl!.deleteFramebuffer(target.framebuffer);
    gl!.deleteTexture(target.color);
    gl!.deleteTexture(target.height);
  }

  // ----- state -----
  let width = 0;
  let height = 0;
  let kept: Target | null = null;
  let working: Target | null = null;
  // What the kept targets hold: the view they were painted for, and how many of `order` are in them.
  let keptView: View | null = null;
  let keptCount = 0;
  let time = 0;
  let playing = false;
  let frame = 0;
  let last = 0;
  let disposed = false;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.round(canvas.clientWidth * ratio);
    let h = Math.round(canvas.clientHeight * ratio);
    const over = Math.max(w, h) / MAX_PIXELS;
    if (over > 1) {
      w = Math.round(w / over);
      h = Math.round(h / over);
    }
    if (w < 2 || h < 2 || (w === width && h === height)) return;
    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    release(kept);
    release(working);
    kept = target(w, h);
    working = target(w, h);
    keptView = null;
    draw();
  }

  function clear(into: Target) {
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, into.framebuffer);
    gl!.viewport(0, 0, width, height);
    gl!.clearBufferfv(gl!.COLOR, 0, PRIMER);
    gl!.clearBufferfv(gl!.COLOR, 1, [0, 0, 0, 0]);
  }

  // Draws one stroke, `amount` of the way through, into the bound target.
  function paint(stroke: Stroke, amount: number, view: View) {
    const pxPerUnit = width / (CANVAS.width / view.zoom);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    if (stroke.type === 'paint') {
      const mesh = meshes.get(stroke)!;
      const { program, at } = strokeProgram;
      gl!.useProgram(program);
      gl!.uniform4f(at('u_view'), ...viewUniform(view));
      gl!.uniform3f(at('u_color'), ...stroke.color);
      gl!.uniform3f(at('u_streak'), ...stroke.streak);
      gl!.uniform1f(at('u_streakAmount'), stroke.streakAmount);
      gl!.uniform1f(at('u_thickness'), stroke.thickness);
      // A machine drives on past the end of the paint: the stroke stops where the paint does.
      const painted = stroke.paintLength ?? stroke.length;
      gl!.uniform1f(at('u_length'), painted);
      gl!.uniform1f(at('u_head'), Math.min(painted, stroke.length * amount));
      gl!.uniform1f(at('u_seed'), stroke.seed);
      gl!.uniform1f(at('u_pxPerUnit'), pxPerUnit);
      gl!.uniform1f(at('u_heightScale'), heightScale);
      gl!.uniform4f(at('u_shape'), stroke.rag, stroke.lip, stroke.cover, stroke.grain);
      gl!.uniform4f(at('u_end'), stroke.lump, stroke.dry, stroke.front, stroke.pencil ? 1 : 0);
      gl!.uniform1f(at('u_stones'), stroke.stones ?? 0);
      gl!.uniform1f(at('u_blocks'), stroke.blocks ?? 0);
      gl!.uniform1f(at('u_shoulder'), stroke.shoulder ?? 0);
      gl!.bindVertexArray(strokeArray);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, mesh.first, mesh.count);
    } else {
      const sprite = SPRITES[stroke.sprite];
      const { program, at } = spriteProgram;
      // Light from the top left throws the shadow down and to the right, whichever way the figure faces.
      const cos = Math.cos(stroke.angle);
      const sin = Math.sin(stroke.angle);
      const [sx, sy] = [0.9 * stroke.scale, 1.1 * stroke.scale];
      const [hx, hy] = [sprite.half[0] * stroke.scale, sprite.half[1] * stroke.scale];
      gl!.useProgram(program);
      gl!.uniform4f(at('u_view'), ...viewUniform(view));
      gl!.uniform2f(at('u_at'), ...stroke.at);
      gl!.uniform1f(at('u_angle'), stroke.angle);
      gl!.uniform2f(at('u_half'), hx, hy);
      gl!.uniform4f(at('u_rect'), ...sprite.rect);
      gl!.uniform1f(at('u_reveal'), amount * 1.15);
      gl!.uniform1f(at('u_seed'), stroke.seed);
      gl!.uniform2f(at('u_shadow'), (sx * cos + sy * sin) / hx, (-sx * sin + sy * cos) / hy);
      gl!.uniform1f(at('u_shade'), sprite.shadow ? 0.55 : 0);
      gl!.uniform1f(at('u_heightScale'), heightScale);
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, atlas);
      gl!.uniform1i(at('u_atlas'), 0);
      gl!.bindVertexArray(quadArray);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    }
    gl!.disable(gl!.BLEND);
  }

  // Brings the kept targets up to `time` for `view`, from blank if they are ahead of it or painted for another view.
  function keep(view: View) {
    const behind = keptCount > 0 && order[keptCount - 1]!.end > time;
    if (!sameView(keptView, view) || behind) {
      clear(kept!);
      keptView = view;
      keptCount = 0;
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, kept!.framebuffer);
    gl!.viewport(0, 0, width, height);
    while (keptCount < order.length && order[keptCount]!.end <= time) paint(order[keptCount++]!, 1, view);
  }

  function bindTargetTextures(source: Target, program: ReturnType<typeof compile>) {
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, source.color);
    gl!.uniform1i(program.at('u_color'), 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, source.height);
    gl!.uniform1i(program.at('u_height'), 1);
  }

  function draw() {
    if (!kept || !working || disposed) return;
    const view = whole ? WHOLE : viewAt(time);
    keep(view);
    const active = strokes.filter((stroke) => stroke.start <= time && time < stroke.end);
    let source = kept;
    if (active.length > 0) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, working.framebuffer);
      gl!.viewport(0, 0, width, height);
      gl!.useProgram(copyProgram.program);
      bindTargetTextures(kept, copyProgram);
      gl!.bindVertexArray(quadArray);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      for (const stroke of active) paint(stroke, progress(stroke, time), view);
      source = working;
    }

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, width, height);
    const { program, at } = lightProgram;
    gl!.useProgram(program);
    bindTargetTextures(source, lightProgram);
    gl!.uniform2f(at('u_texel'), 1 / width, 1 / height);
    gl!.uniform1f(at('u_unitsPerPx'), CANVAS.width / view.zoom / width);
    gl!.uniform4f(at('u_view'), ...viewUniform(view));
    gl!.uniform1f(at('u_heightScale'), heightScale);
    gl!.bindVertexArray(quadArray);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);

    placeTool?.(view);
    events.onTime(time, stepAt(time));
  }

  const placeTool = tools && toolsOver(tools, strokes, () => time);

  // ----- the clock -----
  function tick(now: number) {
    frame = 0;
    if (!playing) return;
    time = Math.min(DURATION, time + Math.min(0.05, (now - last) / 1000));
    last = now;
    draw();
    if (time >= DURATION) {
      playing = false;
      events.onState({ playing });
    } else frame = requestAnimationFrame(tick);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  return {
    seed,
    duration: DURATION,
    play() {
      if (playing) return;
      if (time >= DURATION) time = 0;
      playing = true;
      last = performance.now();
      events.onState({ playing });
      frame = requestAnimationFrame(tick);
    },
    pause() {
      if (!playing) return;
      playing = false;
      cancelAnimationFrame(frame);
      events.onState({ playing });
    },
    seek(to: number) {
      time = Math.min(DURATION, Math.max(0, to));
      draw();
    },
    snapshot() {
      // Drawn again first: the canvas keeps what was drawn only until the frame is shown.
      draw();
      return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The canvas could not be saved'))), 'image/png'));
    },
    dispose() {
      disposed = true;
      playing = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      release(kept);
      release(working);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
