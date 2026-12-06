// GLSL for the painting. Strokes are drawn into two targets at once: the paint's colour, and its height in
// millimetres. The lighting pass then reads the height as relief, lit from the top left like a painting on a wall.

const HEADER = `#version 300 es
precision highp float;
`;

const NOISE = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amplitude * vnoise(p);
    p = p * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return sum / 0.9375;
}
`;

// Painting units (millimetres, y down) to clip space, for the part of the canvas in view.
const VIEW = `
uniform vec4 u_view;
vec4 toClip(vec2 p) {
  vec2 c = (p - u_view.xy) / u_view.zw;
  return vec4(c.x, -c.y, 0.0, 1.0);
}
`;

export const STROKE_VS = `${HEADER}${VIEW}
layout(location = 0) in vec2 a_pos;
// Distance along the stroke, and across it in half-widths.
layout(location = 1) in vec2 a_sv;
// The stroke's half-width here.
layout(location = 2) in float a_w;
out vec2 v_sv;
out vec2 v_pos;
out float v_w;
void main() {
  v_sv = a_sv;
  v_w = a_w;
  v_pos = a_pos;
  gl_Position = toClip(a_pos);
}
`;

export const STROKE_FS = `${HEADER}${NOISE}
in vec2 v_sv;
in vec2 v_pos;
in float v_w;
uniform vec3 u_color;
uniform vec3 u_streak;
uniform float u_streakAmount;
uniform float u_thickness;
uniform float u_length;
uniform float u_head;
uniform float u_seed;
uniform float u_pxPerUnit;
// Heights are stored as they are in a float target, or scaled down to fit an 8-bit one.
uniform float u_heightScale;
// rag, lip, cover, grain
uniform vec4 u_shape;
// lump, dry, front, pencil
uniform vec4 u_end;
// How high the stones are in a wall's face, or 0 for paint laid flat.
uniform float u_stones;
// How long the blocks of a parapet are, or 0 for paint laid in one piece.
uniform float u_blocks;
// How wide the paint's rounded shoulders are, in millimetres, or 0 for as wide as the stroke makes them. A screed
// leaves them steep.
uniform float u_shoulder;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_height;

// Dry stone walling, as the pass is held up on: stones of every size and shape, wider than they are high, packed in
// rough courses without mortar. Measured in stone heights. Gives how far it is to the gap around the stone, in stone
// heights, and a number for the stone.
vec2 walling(vec2 p) {
  // Squashed across, so the stones lie flat, and each course pushed along by its own amount.
  vec2 q = vec2(p.x * 0.58, p.y);
  q.x += hash12(vec2(floor(q.y), 4.0)) * 3.0;
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float first = 8.0;
  float second = 8.0;
  vec2 owner = cell;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      // Each stone's middle, kept near the middle of its course so the courses still read.
      vec2 o = vec2(0.15 + 0.7 * hash12(cell + g), 0.35 + 0.3 * hash12(cell + g + 19.19));
      vec2 r = (g + o - f) * vec2(1.0 / 0.58, 1.0);
      float d = dot(r, r);
      if (d < first) {
        second = first;
        first = d;
        owner = cell + g;
      } else if (d < second) second = d;
    }
  }
  // Half the difference of the distances to the two nearest middles: about how far it is to the gap between them.
  float d = (sqrt(second) - sqrt(first)) * 0.5;
  return vec2(d, hash12(owner + 7.3));
}

void main() {
  float s = v_sv.x;
  float v = v_sv.y;
  float w = v_w;
  float a = abs(v);
  float x = v * w;
  float side = v < 0.0 ? 0.0 : 1.0;
  float seed = u_seed;
  float px = 1.0 / u_pxPerUnit;

  // Each side of the stroke wanders and tears on its own.
  float wander = fbm(vec2(s * 0.012 + seed, side * 7.0 + seed)) * 2.0 - 1.0;
  float tear = fbm(vec2(s * 0.09 + seed * 1.7, side * 11.0 + seed)) * 2.0 - 1.0;
  float edge = 1.0 - u_shape.x * (0.05 + 0.06 * wander + 0.012 * tear * min(1.0, w / 20.0));
  // How far inside the side edge, in millimetres.
  float inside = (edge - a) * w;
  float cover = smoothstep(-0.6 * px, 0.6 * px, inside);

  // The front: where the tool is, or where it lifted. The middle leads a little.
  float lead = u_end.z * w * (1.0 - a * a);
  float jag = (vnoise(vec2(x * 0.3 + seed, seed * 2.0)) - 0.5) * min(w * 0.12, 3.0);
  float behind = u_head + lead + jag - s;
  cover *= smoothstep(-0.6 * px, 0.6 * px, behind);
  // The start, rounded where the tool landed.
  float landing = w * 0.3 * sqrt(max(1.0 - a * a, 0.0)) + (vnoise(vec2(x * 0.3 + seed * 3.0, 1.0)) - 0.5) * min(w * 0.1, 2.5);
  cover *= smoothstep(-0.6 * px, 0.6 * px, s + landing);

  if (u_end.w > 0.5) {
    // Graphite catches on the canvas grain.
    float grain = vnoise(v_pos * 1.9) * 0.55 + vnoise(v_pos * 0.37 + seed) * 0.45;
    float alpha = cover * (0.25 + 0.5 * smoothstep(0.2, 0.7, grain));
    o_color = vec4(u_color * alpha, alpha);
    o_height = vec4(0.0);
    return;
  }

  float t = clamp(s / u_length, 0.0, 1.0);
  // Thick where the tool landed with a full load, thinner as it runs out. A wall's face is built, not spread, and
  // stays as thick all along.
  float thick = u_stones > 0.0 ? u_thickness : u_thickness * mix(1.12, 0.8, t);
  // Paint has rounded shoulders, and is pushed up into ridges just inside each edge.
  float shoulder = smoothstep(0.0, u_shoulder > 0.0 ? max(u_shoulder, 0.6 * px) : min(2.4, w * 0.3), inside);
  float lipAt = min(2.8, w * 0.28);
  float lipWidth = min(1.7, w * 0.2);
  float lipSize = 0.5 + 0.9 * vnoise(vec2(s * 0.07 + seed * 5.0, side * 3.0));
  float lip = u_shape.y * lipSize * exp(-pow((inside - lipAt) / lipWidth, 2.0));
  // Grooves along the stroke, from grit under the knife or the bristles of the brush. They stay at least a couple
  // of pixels apart, and get finer as the view zooms in.
  float across = min(0.6, 0.42 * u_pxPerUnit);
  float grooves = fbm(vec2(x * across + seed * 9.0, s * 0.012 + seed));
  float h = shoulder * thick * (1.0 + lip + u_shape.w * (grooves - 0.5) * 2.0);

  // The paint carried in front of the tool, which stays heaped where it lifts.
  float lumpWidth = min(w * 0.3, 14.0) + 2.0;
  float crumple = fbm(vec2(x * 0.07 + seed, s * 0.1 - seed));
  float lump = exp(-pow((behind - lumpWidth * 0.75) / lumpWidth, 2.0)) * (0.45 + crumple);
  h += u_end.x * thick * lump * shoulder;

  // Towards the end of a dry stroke the bristles skip, and the paint beneath shows through.
  if (u_end.y > 0.0) {
    float dryness = u_end.y * smoothstep(0.55, 1.0, t);
    float bristles = fbm(vec2(x * 0.32 + seed * 4.0, s * 0.008));
    float kept = smoothstep(dryness - 0.06, dryness + 0.06, bristles + 0.12);
    cover *= kept;
  }

  // Small air bubbles that burst as the paint dries.
  vec2 cell = vec2(s, x) * 0.16;
  vec2 id = floor(cell);
  vec2 spot = vec2(hash12(id + 1.3), hash12(id + 2.7)) * 0.5 + 0.25;
  float bubble = 0.1 + 0.16 * hash12(id + 5.1);
  float pit = step(0.985, hash12(id + seed * 3.7)) * smoothstep(bubble, bubble * 0.3, length(fract(cell) - spot));
  h -= pit * thick * 0.35 * shoulder;

  vec3 color = u_color;
  float band = fbm(vec2(x * 0.05 + seed * 13.0, s * 0.0035 + seed * 0.7));
  color = mix(color, u_streak, smoothstep(0.5, 0.72, band) * u_streakAmount);
  color *= 0.97 + 0.1 * (grooves - 0.5);

  if (u_stones > 0.0) {
    // The face leans back a little from the slope up to the road: thickest along its top, under the asphalt, so it
    // turns away from the light, and still standing above the grass at its foot, so it throws a shadow down the slope.
    h = max(0.0, h - shoulder * 0.2 * (v + 1.0) * w);
    // The stones, set in the canvas rather than along the stroke so the courses stay level, each a shade of its own
    // and standing a little proud of the mortar. Too small to make out, they blend into an even stone colour.
    vec2 stone = walling(v_pos / u_stones);
    float seen = smoothstep(2.0, 6.0, u_stones * u_pxPerUnit);
    float mortar = (1.0 - smoothstep(0.0, 0.08, stone.x)) * seen;
    color *= mix(1.0, 0.78 + 0.38 * stone.y, seen) * (1.0 - 0.45 * mortar);
    // Darker towards its foot, where the grass crowds it and less of the sky's light gets in.
    color *= mix(1.0, 0.78, smoothstep(0.15, 1.0, (v + 1.0) * 0.5));
    h += shoulder * seen * (0.3 * smoothstep(0.0, 0.35, stone.x) - mortar * 0.3) * min(1.0, u_stones * 0.4);
  }

  if (u_blocks > 0.0) {
    // Every other block whitewashed, the rest left in stone, with a joint pressed in between each.
    float along = s / u_blocks;
    float block = floor(along);
    float stone = mod(block, 2.0);
    color = mix(color, u_streak * (0.9 + 0.2 * hash12(vec2(block, seed))), stone);
    float joint = 1.0 - smoothstep(0.0, max(0.3, 0.8 * px), min(fract(along), 1.0 - fract(along)) * u_blocks);
    color *= 1.0 - 0.4 * joint;
    h -= shoulder * joint * 0.8;
  }

  o_color = vec4(color * cover, cover);
  // New paint covers what is beneath it, but not entirely: some of the old relief still shows through.
  o_height = vec4(h * cover * u_heightScale, 0.0, 0.0, cover * shoulder * u_shape.z);
}
`;

export const SPRITE_VS = `${HEADER}${VIEW}
layout(location = 0) in vec2 a_corner;
uniform vec2 u_at;
uniform float u_angle;
uniform vec2 u_half;
out vec2 v_local;
void main() {
  vec2 d = vec2(cos(u_angle), sin(u_angle));
  vec2 n = vec2(-d.y, d.x);
  v_local = a_corner;
  gl_Position = toClip(u_at + d * a_corner.x * u_half.x + n * a_corner.y * u_half.y);
}
`;

export const SPRITE_FS = `${HEADER}${NOISE}
in vec2 v_local;
uniform sampler2D u_atlas;
// Where the figure is in the atlas, as u0, v0, u1, v1.
uniform vec4 u_rect;
uniform float u_reveal;
uniform float u_seed;
// The shadow's offset, in the figure's own frame, so the light stays at the top left whichever way it faces.
uniform vec2 u_shadow;
// How dark the shadow is, or 0 for none.
uniform float u_shade;
uniform float u_heightScale;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_height;

// Sampled everywhere and masked afterwards: sampling only inside the figure's square leaves the pixels on its edge
// without the neighbours that choose the mipmap level, and they pick up a speck of the whole atlas.
vec4 figure(vec2 local) {
  vec2 inside = step(abs(local), vec2(1.0));
  return texture(u_atlas, mix(u_rect.xy, u_rect.zw, clamp(local, -1.0, 1.0) * 0.5 + 0.5)) * inside.x * inside.y;
}

void main() {
  vec4 body = figure(v_local);
  vec2 at = v_local - u_shadow;
  vec2 blur = vec2(0.025, 0.045);
  float shade = figure(at).a * 0.4
    + (figure(at + blur * vec2(1.0, 1.0)).a + figure(at + blur * vec2(-1.0, 1.0)).a
    + figure(at + blur * vec2(1.0, -1.0)).a + figure(at + blur * vec2(-1.0, -1.0)).a) * 0.15;
  // Painted in from the front to the back, in uneven dabs.
  float from = 0.5 - v_local.x * 0.5;
  float dabs = vnoise(v_local * vec2(7.0, 4.0) + u_seed);
  float shown = 1.0 - smoothstep(u_reveal - 0.1, u_reveal, from * 0.85 + dabs * 0.15);
  vec4 color = body + vec4(0.0, 0.0, 0.0, shade * u_shade) * (1.0 - body.a);
  o_color = color * shown;
  o_height = vec4(0.25 * body.a * shown * u_heightScale, 0.0, 0.0, 0.0);
}
`;

export const QUAD_VS = `${HEADER}
layout(location = 0) in vec2 a_corner;
out vec2 v_uv;
void main() {
  v_uv = a_corner * 0.5 + 0.5;
  gl_Position = vec4(a_corner, 0.0, 1.0);
}
`;

export const COPY_FS = `${HEADER}
in vec2 v_uv;
uniform sampler2D u_color;
uniform sampler2D u_height;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_height;
void main() {
  o_color = texture(u_color, v_uv);
  o_height = texture(u_height, v_uv);
}
`;

export const LIGHT_FS = `${HEADER}${NOISE}
in vec2 v_uv;
uniform sampler2D u_color;
uniform sampler2D u_height;
uniform vec2 u_texel;
uniform float u_unitsPerPx;
uniform vec4 u_view;
uniform float u_heightScale;
out vec4 o_color;

float H(vec2 uv) { return texture(u_height, uv).r / u_heightScale; }

void main() {
  vec4 paint = texture(u_color, v_uv);
  // Painting units, for the canvas weave and the light falling off towards the corners.
  vec2 p = u_view.xy + vec2(v_uv.x * 2.0 - 1.0, 1.0 - v_uv.y * 2.0) * u_view.zw;

  float h = H(v_uv);
  // The primed canvas under the paint: a fine weave, only where the paint is thin enough to show it.
  float bare = 1.0 - smoothstep(0.0, 0.7, h);
  float fine = smoothstep(0.9, 0.35, u_unitsPerPx);
  float weave = (sin(p.x * 2.6) * sin(p.y * 2.6 + sin(p.x * 0.7)) * 0.5 + 0.5) * fine + vnoise(p * 1.3) * (1.0 - fine);
  vec2 dx = vec2(u_texel.x, 0.0);
  vec2 dy = vec2(0.0, u_texel.y);
  float hx = H(v_uv + dx) - H(v_uv - dx);
  float hy = H(v_uv + dy) - H(v_uv - dy);
  vec2 slope = vec2(hx, hy) / (2.0 * u_unitsPerPx);
  vec3 n = normalize(vec3(-slope * 1.15, 1.0));

  // Lit from the top left and a little above.
  vec3 light = normalize(vec3(-0.58, 0.62, 0.6));
  vec2 toward = normalize(light.xy);
  float rise = light.z / length(light.xy);
  // Shadows from ridges and heaps between this point and the light.
  float step = max(0.7, u_unitsPerPx * 1.2);
  float blocked = 0.0;
  for (int i = 1; i <= 14; i++) {
    float d = float(i) * step;
    float there = H(v_uv + toward * (d / u_unitsPerPx) * u_texel);
    blocked = max(blocked, (there - (h + d * rise)) / (0.5 + d * 0.12));
  }
  float shadow = 1.0 - 0.72 * clamp(blocked, 0.0, 1.0);
  // Crevices between strokes catch less light.
  float r = max(3.5, u_unitsPerPx * 2.0) / u_unitsPerPx;
  float around = (H(v_uv + vec2(r, r) * u_texel) + H(v_uv + vec2(-r, r) * u_texel) + H(v_uv + vec2(r, -r) * u_texel) + H(v_uv + vec2(-r, -r) * u_texel)) * 0.25;
  float occlusion = clamp(1.0 - (around - h) * 0.09, 0.6, 1.0);

  vec3 albedo = pow(paint.rgb, vec3(2.2));
  albedo *= 1.0 - bare * (1.0 - paint.a) * 0.06 * weave;
  // 1 on a flat surface, more where a slope faces the light.
  float diffuse = max(dot(n, light), 0.0) / light.z;
  vec3 color = albedo * (0.3 + 0.7 * diffuse * shadow) * occlusion;
  // Acrylic dries with a soft sheen.
  vec3 halfway = normalize(light + vec3(0.0, 0.0, 1.0));
  float sheen = pow(max(dot(n, halfway), 0.0), 42.0) * 0.16 * paint.a * shadow;
  color += sheen;
  // The gallery light is brightest in the middle of the canvas.
  vec2 off = (p - vec2(400.0, 470.0)) / vec2(560.0, 700.0);
  color *= 1.04 - 0.1 * dot(off, off);
  o_color = vec4(pow(max(color, 0.0), vec3(1.0 / 2.2)), 1.0);
}
`;
