--[[
    Obimo for OBS Studio  -  the Studio filter
    ------------------------------------------------------------------
    Adds the "Obimo" filter, used by the Studio panel
    (obimo.html). It sits on a Studio helper scene ("Studio: Screen",
    "Studio: Camera", "Studio: Ambient") and its output is the whole
    canvas. It draws the helper's picture inside a rectangle the dock
    sends (x, y, w, h), so a layout change never moves a scene item:
    the dock only changes this filter's numbers, which also lets corners
    and positions glide smoothly.

      frame mode:   rounded / squircle corners, drop shadows, borders
                    (transparent rim, solid offset, snake, glass) and a
                    colour look (Warm, Cool, Mono ...).
      ambient mode: a soft, blurred, dimmed copy of the picture, used
                    as a background behind the screen.

    Why its own script: OBS runs every Lua filter of one script under one
    lock. One filter per script keeps OBS safe from freezes, so the
    camera clean-up filter lives in obimo-color.lua. This file never touches scenes; layout work is in the dock.
--]]

obs = obslua

local VERSION   = "6.9.3"
local FILTER_ID = "obimo_frame_filter"

local function clamp(v, lo, hi)
    if v < lo then return lo end
    if v > hi then return hi end
    return v
end

local function color_to_rgb(c)
    local r = c % 256
    local g = math.floor(c / 256) % 256
    local b = math.floor(c / 65536) % 256
    return r / 255, g / 255, b / 255
end

----------------------------------------------------------------------
-- Mouse: where the cursor is and whether the left button is down.
-- Read straight from Windows (LuaJIT FFI), so nothing else is needed.
-- Cast to our own function types, so another script's declarations
-- of the same functions never clash with ours.
----------------------------------------------------------------------
local mouse = nil   -- nil = not tried yet, false = not available

local function mouse_init()
    if mouse ~= nil then return mouse end
    mouse = false
    local ok, ffi = pcall(require, "ffi")
    if not ok or ffi.os ~= "Windows" then return false end
    pcall(ffi.cdef, "typedef struct { long x; long y; } obimo_point;"
        .. "typedef int (__stdcall *obimo_cursor)(obimo_point *);"
        .. "typedef short (__stdcall *obimo_key)(int);")
    pcall(ffi.cdef, "int GetCursorPos(void *p);")
    pcall(ffi.cdef, "short GetAsyncKeyState(int k);")
    local ok2, m = pcall(function()
        return {
            pt  = ffi.new("obimo_point[1]"),
            gcp = ffi.cast("obimo_cursor", ffi.C.GetCursorPos),
            gks = ffi.cast("obimo_key", ffi.C.GetAsyncKeyState),
        }
    end)
    if ok2 then mouse = m else obs.script_log(obs.LOG_WARNING, "[Obimo] Cursor follow is not available: " .. tostring(m)) end
    return mouse
end

local function mouse_read()
    local m = mouse_init()
    if not m then return nil end
    local ok, r = pcall(m.gcp, m.pt)
    if not ok or r == 0 then return nil end
    local ok2, k = pcall(m.gks, 1)              -- 1 = left mouse button
    return tonumber(m.pt[0].x), tonumber(m.pt[0].y), ok2 and k < 0
end

local BORDERS = { none = 0, transparent = 1, ["solid-left"] = 2, ["solid-right"] = 2, ["solid-down"] = 2, snake = 3, glass = 4 }
local BPOS = { outside = 1, middle = 0, inside = -1 }

----------------------------------------------------------------------
-- Shader
----------------------------------------------------------------------

local EFFECT = [[
uniform float4x4 ViewProj;
uniform texture2d image;
uniform texture2d custom_icon;

uniform float2 out_size;
uniform float2 card;          // the frame's own width and height (px), before any tilt
uniform float3 hx;            // output pixel -> frame uv (a perspective map; flat frames too)
uniform float3 hy;
uniform float3 hz;
uniform float2 uv_offset;
uniform float2 uv_scale;
uniform float2 src_step;      // source uv covered by one output pixel
uniform float  ss_on;
uniform float  mirror;
uniform float  radius;
uniform float4 corners;       // per-corner size: top-left, top-right, bottom-right, bottom-left (1 = the corner size)
uniform float  curv_n;        // superellipse exponent: 2 = circle arc, 4 = squircle
uniform float  max_pad;
uniform float  opacity;       // fades a layer in or out
uniform float4 ring;          // click ring: x, y (frame uv), radius (px), strength
uniform float3 ring_rgb;
uniform float4 ptr_head; // source mapped to frame UV, style, pixels per unit
uniform float2 ptr_tail; // damped position in frame UV
uniform float  ring_w;

uniform float  exposure;
uniform float  contrast;
uniform float  saturation;
uniform float  warmth;
uniform float  tint;
uniform float  fade;
uniform float  glow;

uniform float4 sh1;           // dy, sigma, spread, alpha
uniform float4 sh2;

uniform float  btype;
uniform float  rim_w;
uniform float  rim_a;
uniform float3 b_rgb;        // border colour (solid outline and offset, clear rim)
uniform float  outline_w;
uniform float2 solid_off;
uniform float3 snake_rgb;
uniform float  snake_thick;
uniform float  snake_glow;
uniform float  snake_len;
uniform float  snake_phase;
uniform float  glass_w;
uniform float  glass_refr;
uniform float  glass_rain;
uniform float  b_pos;         // where rim, snake and glass sit: 1 outside, 0 middle, -1 inside
uniform float  feather;       // edge softness in output pixels (also keeps edges smooth when OBS shrinks the picture)
uniform float  glass_frost;
uniform float  glass_shine;
uniform float3 glass_rgb;
uniform float3 sh_rgb;
uniform float  snake_base;

uniform float  amb_dim;
uniform float  amb_sat;
uniform float  amb_zoom;
uniform float2 texel;

sampler_state linearSampler { Filter = Linear; AddressU = Clamp; AddressV = Clamp; };

struct VertData {
    float4 pos : POSITION;
    float2 uv  : TEXCOORD0;
};

VertData VSDefault(VertData v_in)
{
    VertData v_out;
    v_out.pos = mul(float4(v_in.pos.xyz, 1.0), ViewProj);
    v_out.uv  = v_in.uv;
    return v_out;
}

float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }

// rounded box with superellipse corners (superellipse exponent 2..8)
float sd_box(float2 p, float2 b, float r)
{
    // each corner its own size: corners = top-left, top-right, bottom-right, bottom-left (x the corner size)
    float k = p.x < 0.0 ? (p.y < 0.0 ? corners.x : corners.w) : (p.y < 0.0 ? corners.y : corners.z);
    r = min(r * k, min(b.x, b.y));
    float2 q = abs(p) - (b - float2(r, r));
    // Most pixels project onto a straight edge. Only the corner sectors need
    // an Lp norm. Normalize before raising to a power to avoid overflow.
    float longest = max(q.x, q.y);
    if (min(q.x, q.y) <= 0.0) return longest - r;
    if (curv_n <= 2.0001) return length(q) - r;
    float ratio = min(q.x, q.y) / max(longest, 0.000001);
    return longest * pow(1.0 + pow(saturate(ratio), curv_n), 1.0 / curv_n) - r;
}

float shape_d(float2 p) { return sd_box(p, card * 0.5, radius); }

float2 to_uv(float2 pix) { float3 q = float3(pix, 1.0); return float2(dot(hx, q), dot(hy, q)) / dot(hz, q); }

float4 src_at(float2 tuv)
{
    tuv = saturate(tuv);
    if (mirror > 0.5) tuv.x = 1.0 - tuv.x;
    return image.Sample(linearSampler, uv_offset + tuv * uv_scale);
}

// averages the area one output pixel covers when the picture is shrunk a lot
float4 src_area(float2 tuv)
{
    tuv = saturate(tuv);
    if (mirror > 0.5) tuv.x = 1.0 - tuv.x;
    float2 uv = uv_offset + tuv * uv_scale;
    // Single bilinear tap near native size. Four samples for mild
    // downscaling, sixteen for small bubbles and strong minification.
    if (ss_on < 0.5) return image.Sample(linearSampler, uv);
    float2 st = src_step;
    if (ss_on < 1.5) {
        float2 h = st * 0.25;
        float2 j = float2(h.x, -h.y);
        return (image.Sample(linearSampler, uv + h) + image.Sample(linearSampler, uv - h)
              + image.Sample(linearSampler, uv + j) + image.Sample(linearSampler, uv - j)) * 0.25;
    }
    float4 acc = float4(0.0, 0.0, 0.0, 0.0);
    for (int j = 0; j < 4; j++) {
        for (int i = 0; i < 4; i++) {
            float2 o = (float2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
            acc += image.Sample(linearSampler, uv + o * st);
        }
    }
    return acc / 16.0;
}

float3 look(float3 c, float2 tuv)
{
    if (glow > 0.0) {   // Dreamy: blend toward a soft, brighter copy
        float2 g = float2(0.012, 0.012 * card.x / max(card.y, 1.0));
        float3 s = float3(0.0, 0.0, 0.0);
        for (int k = 0; k < 8; k++) {
            float an = 6.2831853 * (float(k) + 0.5) / 8.0;
            s += src_at(tuv + float2(cos(an), sin(an)) * g).rgb;
        }
        s /= 8.0;
        c = lerp(c, max(c, s), glow);
    }
    c *= exposure;
    c = (c - 0.5) * contrast + 0.5;
    float l = luma(c);
    c = lerp(float3(l, l, l), c, saturation);
    c *= float3(1.0 + 0.09 * warmth, 1.0 + 0.01 * warmth - 0.05 * tint, 1.0 - 0.09 * warmth);
    c = c * (1.0 - fade * 0.22) + fade * 0.13;
    return saturate(c);
}

float shadow_a(float2 p, float4 s, float sc)
{
    if (s.w <= 0.0) return 0.0;
    float d = (shape_d(p - float2(0.0, s.x)) - s.z) / sc;
    return s.w / (1.0 + exp(1.7 * d / max(s.y, 0.5)));
}

float4 over(float4 top, float4 under) { return top + under * (1.0 - top.a); }   // premultiplied

float inside(float x) { return saturate(0.5 - x / feather); }   // 1 inside an edge, 0 outside, soft over feather px

float2 nrm(float2 p)   // outward direction of the edge at p
{
    float2 gr = float2(shape_d(p + float2(1.0, 0.0)) - shape_d(p - float2(1.0, 0.0)),
                       shape_d(p + float2(0.0, 1.0)) - shape_d(p - float2(0.0, 1.0)));
    return gr / max(length(gr), 0.0001);
}

// One split RGB sample at the lens centre, ten symmetric pairs on
// staggered rings. The frost slider changes optical spread as well as tint.
float3 lens(float2 uv, float2 split_uv, float2 spread_uv)
{
    float3 centre = float3(src_at(uv + split_uv).r, src_at(uv).g, src_at(uv - split_uv).b);
    if (glass_frost < 0.001) return centre;
    // Resolve high frost without leaving a legible copy of the original text.
    float central_weight = 2.0 * (1.0 - glass_frost) * (1.0 - glass_frost);
    float3 acc = centre * central_weight;
    for (int i = 0; i < 10; i++) {
        float ang = float(i) * 2.39996323;
        float2 o = float2(cos(ang), sin(ang)) * sqrt((float(i) + 0.5) / 10.0) * spread_uv;
        acc += src_at(uv + o).rgb + src_at(uv - o).rgb;
    }
    return acc / (20.0 + central_weight);
}

// A band and a frame share the same subpixels. Compositing independent
// coverage masks makes an unintended transparent seam at their shared edge.
// Subtract only the actual intersection before adding the premultiplied band.
float4 paint_band(float4 frame, float4 base, float d, float lo, float hi, float3 rgb, float strength)
{
    float covered = max(0.0, inside(d - hi) - inside(d - lo));
    float common = max(0.0, inside(d - min(hi, 0.0)) - inside(d - lo));
    return frame + (float4(rgb, 1.0) * covered - base * common) * strength;
}

float4 PSFrame(VertData v_in) : TARGET
{
    float2 pix = v_in.uv * out_size;
    if (dot(hz, float3(pix, 1.0)) <= 0.0) return float4(0.0, 0.0, 0.0, 0.0);   // past a tilted frame's horizon
    float2 tuv = to_uv(pix);                  // where this pixel lands on the (maybe tilted) frame
    float2 p = (tuv - 0.5) * card;            // frame pixels from its centre
    float2 ex = (to_uv(pix + float2(1.0, 0.0)) - tuv) * card;
    float2 ey = (to_uv(pix + float2(0.0, 1.0)) - tuv) * card;
    float sc = max(max(length(ex), length(ey)), 0.0001);   // frame px per output px (1 when flat)
    // true distance to the edge in output pixels: the shape's own distance divided by how fast it
    // changes per output pixel, so Mac/squircle corners and tilted frames get the same clean edge
    float D = shape_d(p);
    // Symmetric half-pixel differences avoid a one-sided bias at tiny corners.
    float2 gD = float2(shape_d(p + ex * 0.5) - shape_d(p - ex * 0.5),
                       shape_d(p + ey * 0.5) - shape_d(p - ey * 0.5));
    float gl = max(length(gD), 0.0001);
    float d = D / gl;
    if (d > max_pad) return float4(0.0, 0.0, 0.0, 0.0);
    float4 col = src_area(tuv);
    col.rgb = look(col.rgb, tuv);

    // where a border sits: outside [0, w], middle [-w/2, w/2], inside [-w, 0]
    float lo_k = (b_pos - 1.0) * 0.5, hi_k = (b_pos + 1.0) * 0.5;

    // glass, inside: the edge band bends the picture like a lens, frosts it and catches light top-left
    if (btype > 3.5 && b_pos < -0.5 && d < feather) {
        float depth = -d;
        float rim = inside(depth - glass_w);
        if (rim > 0.0) {
            float2 n = nrm(p);
            float t = saturate(depth / glass_w);
            float bend = (1.0 - t) * (1.0 - t) * glass_w * glass_refr;
            float2 rc = tuv - n * bend * sc / card;
            float2 ca = n * glass_rain * 3.0 / card;
            float2 spread_uv = min(glass_w * 0.85, 14.0 * out_size.y / 1080.0) * glass_frost * sc / card;
            float3 fr = lens(rc, ca, spread_uv);
            float3 gc = lerp(look(fr, tuv), glass_rgb, 0.04 + 0.28 * glass_frost);
            float2 L = normalize(float2(-1.0, -1.0));
            float edge = exp(-max(depth, 0.0) / max(glass_w * 0.22, feather));
            float spec = (pow(saturate(dot(n, L)), 2.0) + pow(saturate(dot(n, -L)), 3.0) * 0.35) * edge * glass_shine;
            float lw = feather + 0.5;
            float line_d = (depth - glass_w) / lw;
            float ln = exp(-line_d * line_d) * 0.25 * glass_shine;   // ('line' is a reserved word in HLSL)
            gc = saturate(gc + float3(spec + ln, spec + ln, spec + ln) * 0.9);
            col.rgb = lerp(col.rgb, gc, rim);
        }
    }

    if (ring.w > 0.0) {                       // click ring: a soft circle that grows and fades
        float rl = length((tuv - ring.xy) * card) / sc;
        float delta_r = abs(rl - ring.z);
        float ra = ring.w * saturate(0.5 + ring_w * 0.5 - delta_r);
        float contrast_rim = ring.w * saturate(1.5 + ring_w * 0.5 - delta_r);
        float fill = ring.w * 0.18 * saturate(1.0 - rl / max(ring.z, 1.0));
        col.rgb *= 1.0 - 0.30 * (contrast_rim - ra);
        col.rgb = lerp(col.rgb, ring_rgb, saturate(ra + fill));
    }

    if (ptr_head.z > 0.5) {
        float unit_px = max(0.1, ptr_head.w * sc);
        float2 q = (tuv - ptr_head.xy) * card / unit_px;
        float2 delta = (ptr_tail - ptr_head.xy) * card / unit_px;
        float len2 = dot(delta, delta);
        float tline = saturate(dot(q, delta) / max(0.001, len2));
        float fade_trail = (1.0 - tline) * saturate(len2 / 49.0);
        float dist_trail = length(q - delta * tline);
        col.rgb = lerp(col.rgb, ring_rgb, 0.65 * fade_trail * saturate(5.0 * (1.0 - tline) - dist_trail));
        if (ptr_head.z > 3.5) {
            float2 icon_uv = q / 32.0 + float2(0.5, 0.5);
            if (abs(q.x) <= 16.0 && abs(q.y) <= 16.0) {
                float4 icon_px = custom_icon.Sample(linearSampler, icon_uv);
                col.rgb = lerp(col.rgb, icon_px.rgb, icon_px.a);
            }
        } else {
        float pd = length(q) - 7.5;
        if (ptr_head.z < 1.5) {
            // Arrow tip at the actual mouse hotspot, union of wedge and stem.
            float wedge = max(-q.x, max((q.x - 0.85*q.y)*0.76, (q.y + 0.45*q.x - 21.0)*0.91));
            float2 shaft = float2(dot(q,float2(0.91,-0.415)), dot(q,float2(0.415,0.91)));
            pd = min(wedge, max(abs(shaft.x) - 2.5, abs(shaft.y - 20.0) - 7.0));
        } else if (ptr_head.z > 2.5) {
            float2 aq = abs(q);
            pd = max(min(aq.x, aq.y) - 1.45, max(aq.x, aq.y) - 12.0);
        }
        float aa_ptr = unit_px / sc;
        col.rgb = lerp(col.rgb, float3(0.02,0.025,0.04), 0.88 * saturate(0.5 + (1.6 - pd)*aa_ptr));
        col.rgb = lerp(col.rgb, ring_rgb, saturate(0.5 - pd*aa_ptr));
        }
    }

    float a = col.a * inside(d);
    float4 res = float4(0.0, 0.0, 0.0, 0.0);

    // drop shadows (two layers, like CSS box-shadow)
    float s1 = shadow_a(p, sh1, gl), s2 = shadow_a(p, sh2, gl);
    float sa = 1.0 - (1.0 - s1) * (1.0 - s2);
    res = float4(sh_rgb * sa, sa);

    if (btype > 1.5 && btype < 2.5) {        // solid: an offset block behind the frame, plus an outline round it
        float ds = (shape_d(p - solid_off * sc) / gl) - outline_w;
        float fs = inside(ds);
        res = over(float4(b_rgb * fs, fs), res);
        float ol = inside(d - outline_w);
        res = over(float4(b_rgb * ol, ol), res);
    }

    float4 base = float4(col.rgb * col.a, col.a);
    float4 frame = float4(col.rgb * a, a);

    if (btype > 0.5 && btype < 1.5) {        // clear rim: a see-through band in its colour
        float bl = rim_w * lo_k, bh = rim_w * hi_k;
        frame = paint_band(frame, base, d, bl, bh, b_rgb, rim_a);
    }

    // glass, outside or middle: a frosted band that takes the picture's own colours,
    // lit from the top-left, with two soft edge lines (wide enough to stay smooth when shrunk)
    if (btype > 3.5 && b_pos > -0.5) {
        float bl = glass_w * lo_k, bh = glass_w * hi_k;
        float band = inside(d - bh) - inside(d - bl);
        if (band > 0.0) {
            float2 n = nrm(p);
            float t = saturate((d - bl) / glass_w);
            float travel = max(d, 0.0) + glass_w * (0.5 + glass_refr * (1.0 - t) * (1.0 - t));
            float2 mu = tuv - n * travel * sc / card;
            float2 ca = n * glass_rain * 3.0 * out_size.y / 1080.0 / card;
            float2 spread_uv = glass_w * glass_frost * 1.45 * sc / card;
            float3 fr = lens(mu, ca, spread_uv);
            float3 gc = lerp(look(fr, mu), glass_rgb, 0.08 + 0.55 * glass_frost);
            float2 L = normalize(float2(-1.0, -1.0));
            float bevel = sin(t * 3.14159);
            float spec = (pow(saturate(dot(n, L)), 2.0) * (0.10 + 0.30 * bevel) + pow(saturate(dot(n, -L)), 3.0) * 0.10 * bevel) * glass_shine;
            // Distinct inner and outer catches, capped on very thin bezels.
            float lw = min(glass_w * 0.34, max(0.85, feather * 0.72));
            float da = (d - bh + lw * 0.65) / lw;
            float db = (d - bl - lw * 0.65) / lw;
            float lines = (exp(-da * da) * 0.53 + exp(-db * db) * 0.26) * glass_shine;
            gc = saturate(gc + float3(spec + lines, spec + lines, spec + lines));
            float ga = saturate(0.08 + 0.53 * glass_frost + spec + lines);
            frame = paint_band(frame, base, d, bl, bh, gc, ga);
        }
    }

    res = over(frame, res);

    if (btype > 2.5 && btype < 3.5) {        // snake: a light streak running round the edge
        float2 hb = card * 0.5;
        float u = atan2(p.y / hb.y, p.x / hb.x) / 6.2831853 + 0.5;
        float behind = frac(snake_phase - u);
        float streak = behind < snake_len ? pow(1.0 - behind / snake_len, 1.6) : 0.0;
        float ds = d - b_pos * snake_thick * 0.9;
        float cw = max(snake_thick * 0.5, feather);
        float core = exp(-pow(ds / cw, 2.0));
        float halo = exp(-abs(ds) / max(snake_thick * 2.5, 1.0)) * snake_glow;
        float base = exp(-pow(ds / max(snake_thick * 0.35, feather), 2.0)) * snake_base;
        float3 hot = lerp(snake_rgb, float3(1.0, 1.0, 1.0), 0.55);
        float la = saturate((core + halo) * streak + base);
        float3 lc = lerp(snake_rgb, hot, saturate(streak * core));
        res = over(float4(lc * la, la), res);
    }

    return float4(res.rgb / max(res.a, 0.0001), res.a * opacity);
}

// box filter: average 16 taps spread over src_step (a down-scaling step)
float4 PSDown(VertData v_in) : TARGET
{
    float4 acc = float4(0.0, 0.0, 0.0, 0.0);
    for (int j = 0; j < 4; j++) {
        for (int i = 0; i < 4; i++) {
            float2 o = (float2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
            acc += image.Sample(linearSampler, v_in.uv + o * src_step);
        }
    }
    return acc / 16.0;
}

// ambient background: soft blur of a tiny copy, zoomed in, dimmed
float4 PSAmbient(VertData v_in) : TARGET
{
    float2 uv = 0.5 + (v_in.uv - 0.5) / amb_zoom;
    float3 acc = float3(0.0, 0.0, 0.0);
    // Four symmetric taps per axis, sampling the already downscaled texture.
    // The two inner taps on each axis carry 70% of the Gaussian weight.
    for (int j = 0; j < 4; j++) {
        float dy = (float(j) - 1.5) * 2.2;
        float wy = (j == 1 || j == 2) ? 0.35 : 0.15;
        for (int i = 0; i < 4; i++) {
            float dx = (float(i) - 1.5) * 2.2;
            float wx = (i == 1 || i == 2) ? 0.35 : 0.15;
            acc += image.Sample(linearSampler, uv + float2(dx, dy) * texel).rgb * (wx * wy);
        }
    }
    float3 c = acc;
    float l = luma(c);
    c = lerp(float3(l, l, l), c, amb_sat) * amb_dim;
    return float4(saturate(c), 1.0);
}

technique Frame   { pass { vertex_shader = VSDefault(v_in); pixel_shader = PSFrame(v_in); } }
technique Down    { pass { vertex_shader = VSDefault(v_in); pixel_shader = PSDown(v_in); } }
technique Ambient { pass { vertex_shader = VSDefault(v_in); pixel_shader = PSAmbient(v_in); } }
]]

local PARAMS = {
    "image", "custom_icon", "out_size", "uv_offset", "uv_scale", "src_step", "ss_on", "mirror", "radius", "corners", "curv_n", "max_pad", "opacity", "ring", "ring_w", "ring_rgb", "ptr_head", "ptr_tail", "card", "hx", "hy", "hz", "rim_a", "b_rgb",
    "exposure", "contrast", "saturation", "warmth", "tint", "fade", "glow",
    "sh1", "sh2", "btype", "rim_w", "outline_w", "solid_off",
    "snake_rgb", "snake_thick", "snake_glow", "snake_len", "snake_phase",
    "glass_w", "glass_refr", "glass_rain", "b_pos", "feather", "glass_frost", "glass_shine", "glass_rgb", "sh_rgb", "snake_base", "amb_dim", "amb_sat", "amb_zoom", "texel",
}

local g_fx, g_p, g_failed = nil, nil, false
local g_trash = {}

local function ensure_fx()
    if g_fx ~= nil or g_failed then return g_fx end
    g_fx = obs.gs_effect_create(EFFECT, "obimo_frame_effect", nil)
    if g_fx == nil then
        g_failed = true
        obs.script_log(obs.LOG_ERROR, "[Obimo] Could not compile the Studio shader.")
        return nil
    end
    g_p = {}
    for _, n in ipairs(PARAMS) do g_p[n] = obs.gs_effect_get_param_by_name(g_fx, n) end
    return g_fx
end

-- The dock downsamples imports to a 64x64 PNG. Decode once per change,
-- never per frame. No user-provided path is opened by this filter.
local alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local digits, icon_trash = {}, {}
for i=1,#alphabet do digits[alphabet:byte(i)]=i-1 end
local function read_icon(encoded)
    if not encoded or #encoded < 44 or #encoded > 32768 or #encoded%4 ~= 0 then return nil end
    local bytes = {}
    for i=1,#encoded,4 do
        local a,b,c,d = encoded:byte(i,i+3)
        local x,y,z,w = digits[a],digits[b],digits[c],digits[d]
        if not x or not y or (not z and c~=61) or (not w and d~=61) then return nil end
        local n = x*262144+y*4096+(z or 0)*64+(w or 0)
        bytes[#bytes+1]=string.char(math.floor(n/65536),math.floor(n/256)%256,n%256)
    end
    local png = table.concat(bytes):sub(1,#bytes*3-(encoded:sub(-2)=="==" and 2 or encoded:sub(-1)=="=" and 1 or 0))
    if png:sub(1,24) ~= "\137PNG\r\n\26\n\0\0\0\13IHDR\0\0\0\64\0\0\0\64" then return nil end
    local path = script_path() .. "obimo-cursor-cache.png"
    local file = io.open(path, "wb")
    if not file then return nil end
    local written = file:write(png)
    file:close()
    local texture = written and obs.gs_texture_create_from_file(path) or nil
    os.remove(path)
    return texture
end
local function cursor_texture(data)
    if data.custom_icon ~= data.loaded_icon then
        if data.icon_tex then obs.gs_texture_destroy(data.icon_tex) end
        data.loaded_icon = data.custom_icon
        data.icon_tex = nil
        if #data.loaded_icon > 0 then
            data.icon_tex = read_icon(data.loaded_icon)
            if not data.icon_tex then obs.script_log(obs.LOG_WARNING,"[Obimo] Could not load custom cursor, using dot.") end
        end
    end
    return data.icon_tex
end

local function empty_trash()
    for i=#icon_trash,1,-1 do obs.gs_texture_destroy(icon_trash[i]); icon_trash[i]=nil end
    for i = #g_trash, 1, -1 do obs.gs_texrender_destroy(g_trash[i]); g_trash[i] = nil end
end

----------------------------------------------------------------------
-- Filter
----------------------------------------------------------------------

local f = {}
f.id = FILTER_ID
f.type = obs.OBS_SOURCE_TYPE_FILTER
f.output_flags = obs.OBS_SOURCE_VIDEO

f.get_name = function() return "Obimo" end

local function input_size(data)
    local t = obs.obs_filter_get_target(data.source)
    if t == nil then t = obs.obs_filter_get_parent(data.source) end
    if t == nil then return 0, 0 end
    return obs.obs_source_get_base_width(t), obs.obs_source_get_base_height(t)
end

-- shadow layers, in 1080p pixels: dy, sigma, spread, alpha
local SHADOWS = {
    none   = { { 0, 1, 0, 0 },     { 0, 1, 0, 0 } },
    subtle = { { 14, 22, -6, 0.34 }, { 1, 3, 0, 0.10 } },
    deep   = { { 10, 15, -3, 0.42 }, { 2, 3, 0, 0.12 } },
}

-- everything that depends on the canvas size: runs on the graphics thread (video_tick),
-- only on frames where something it reads has changed
local function compute(data, W, H)
    data.W, data.H = W, H
    if W <= 0 or H <= 0 then return end
    local u = H / 1080
    data.u = u
    local c = data.cur
    local rw, rh = math.max(c.w, 0), math.max(c.h, 0)

    -- cover-crop the picture into the rectangle's shape, then punch in.
    -- "stretch" maps the whole picture into the rectangle.
    local ra, sa = (rw > 0 and rh > 0) and rw / rh or W / H, W / H
    local sx, sy = 1, 1
    if data.fit == "stretch" or rw <= 0 or rh <= 0 then
        sx, sy = 1, 1
    elseif ra > sa then sy = sa / ra else sx = ra / sa end
    -- the visible part of the picture: centred crop, then punched in (zoom x cursor zoom)
    local bx, by = sx, sy
    local z = math.max(1, data.zoom) * math.max(1, data.fz or 1)
    sx, sy = bx / z, by / z
    local x0, y0 = (1 - bx) * 0.5, (1 - by) * 0.5
    local fx, fy = data.fx or 0.5, data.fy or 0.5
    data.uv_sx, data.uv_sy = sx, sy
    data.uv_ox = clamp(fx - sx * 0.5, x0, x0 + bx - sx)
    data.uv_oy = clamp(fy - sy * 0.5, y0, y0 + by - sy)

    -- Move the crop across available source pixels without exposing a blank edge.
    if data.pan_x and data.pan_x ~= 0 then
        data.uv_ox = (1 - sx) * (1 + data.pan_x) * 0.5
    end
    if data.pan_y and data.pan_y ~= 0 then
        data.uv_oy = (1 - sy) * (1 + data.pan_y) * 0.5
    end

    -- click ring, in output pixels (moves with the zoom)
    data.ring_a = 0
    local age = data.t - (data.click_t or -10)
    if data.rings and age >= 0 and age < 0.55 and sx > 0 and sy > 0 then
        local k = age / 0.55
        data.ring_x = (data.click_u - data.uv_ox) / sx
        data.ring_y = (data.click_v - data.uv_oy) / sy
        data.ring_r = (10 + 34 * (1 - (1 - k) * (1 - k))) * u * (data.ring_size or 1)
        data.ring_a = (1 - k) * 0.9
        data.ring_w = math.max(1.25, 2.2 * u * math.sqrt(data.ring_size or 1))
    end
    data.step_x = rw > 0 and sx / rw or 0
    data.step_y = rh > 0 and sy / rh or 0
    local footprint = math.max(data.step_x * W, data.step_y * H) / math.max(0.4, 1 - math.abs(c.p or 0))
    data.ss_on = footprint > 2.5 and 2 or footprint > 1.3 and 1 or 0

    local sh = SHADOWS[data.shadow] or SHADOWS.none
    local ks, kk = data.shadow_s or 1, data.shadow_k or 1
    local sd = data.shadow_d or 1      -- distance: how far the shadow drops
    -- Distance controls the offset independently of the blur and spread.
    data.sh1 = { sh[1][1] * u * sd, sh[1][2] * u * ks, sh[1][3] * u * ks, math.min(1, sh[1][4] * kk) }
    data.sh2 = { sh[2][1] * u * sd, sh[2][2] * u * ks, sh[2][3] * u * ks, math.min(1, sh[2][4] * kk) }

    -- edge softness: at least ~1.6 px at 4K so edges stay smooth when OBS shrinks the picture
    data.feather_px = math.max(1, u * (0.8 + 5 * (data.feather or 0.25)))
    local bt = BORDERS[data.border] or 0
    local bp = BPOS[data.b_pos] or (bt == 3 and 0 or 1)
    data.b_pos_v = bp
    local hi_k = (bp + 1) * 0.5           -- how much of a border sits outside the frame

    -- Offset solids track the frame width. Rims track output pixels.
    local unit = math.max(rw, 200 * u) * 0.18 / 130
    local bw = data.border_w or 1
    -- At 1080p Hairline (35%) is one pixel and Ring (150%) nine.
    -- A continuous response avoids stepping while a width slider is dragged.
    local rim = bw <= 0.35 and bw / 0.35 or bw <= 1 and 1 + 4 * (bw - 0.35) / 0.65 or 5 + 8 * (bw - 1)
    data.rim_px = math.max(0.55, rim * u)
    data.outline_px = math.max(0.75 * u, 4 * unit * bw)
    local off = 24 * unit * (data.solid_k or 1)
    data.solid_dx = (data.border == "solid-left") and -off or (data.border == "solid-down") and 0 or off
    data.solid_dy = off
    data.snake_px = data.snake_thick * u
    local gk = data.glass_wk or 1
    if bp < -0.5 then                     -- inside: a lens rim
        data.glass_px = (12 + 36 * data.glass_int) * 0.45 * u * gk
    else                                  -- outside or middle: a bezel that scales with the frame
        data.glass_px = math.max(4 * u, math.min(rw, rh * 1.78) * (0.010 + 0.016 * data.glass_int) * gk)
    end
    if bt == 4 and hi_k > 0 then          -- the shadow sits under the bezel too
        data.sh1[3] = data.sh1[3] + data.glass_px * hi_k; data.sh2[3] = data.sh2[3] + data.glass_px * hi_k
    end
    data.glass_refr = (0.5 + data.glass_int) * 0.8
    data.glass_rain = 0.75 * math.max(0, (data.glass_int - 0.5) / 0.5)

    local fp = data.feather_px
    local pad = 2 + fp
    for _, s in ipairs({ data.sh1, data.sh2 }) do
        if s[4] > 0 then pad = math.max(pad, math.abs(s[1]) + 4 * s[2] + math.max(s[3], 0)) end
    end
    if bt == 1 then pad = math.max(pad, data.rim_px * hi_k + fp + 2) end
    if bt == 2 then pad = math.max(pad, math.abs(off) * 1.5 + data.outline_px + fp + 2) end
    if bt == 3 then pad = math.max(pad, data.snake_px * 9 + fp + 2) end
    if bt == 4 then pad = math.max(pad, data.glass_px * hi_k + fp + 3) end
    data.max_pad = pad

    -- perspective: the frame is drawn into a quad whose left and right edges can differ in
    -- height (a turn around the vertical axis). Map output pixels back to frame uv with
    -- the inverse of the square-to-quad homography (Heckbert). Flat frames get the same path.
    local qw = (c.q and c.q > 1) and c.q or rw
    local pr = clamp(c.p or 0, -0.6, 0.6)
    local hl, hr = rh, rh
    if pr > 0 then hr = rh * (1 - pr) else hl = rh * (1 + pr) end
    local cy = c.y + rh * 0.5
    local X0, Y0, X1, Y1 = c.x, cy - hl * 0.5, c.x + qw, cy - hr * 0.5
    local X2, Y2, X3, Y3 = c.x + qw, cy + hr * 0.5, c.x, cy + hl * 0.5
    local sxq, syq = X0 - X1 + X2 - X3, Y0 - Y1 + Y2 - Y3
    local a, b, cc, d, e, ff, g, hh
    if math.abs(sxq) < 1e-6 and math.abs(syq) < 1e-6 then
        a, b, cc, d, e, ff, g, hh = X1 - X0, X3 - X0, X0, Y1 - Y0, Y3 - Y0, Y0, 0, 0
    else
        local dx1, dx2, dy1, dy2 = X1 - X2, X3 - X2, Y1 - Y2, Y3 - Y2
        local den = dx1 * dy2 - dx2 * dy1
        if math.abs(den) < 1e-9 then den = 1e-9 end
        g = (sxq * dy2 - dx2 * syq) / den
        hh = (dx1 * syq - sxq * dy1) / den
        a, b, cc = X1 - X0 + g * X1, X3 - X0 + hh * X3, X0
        d, e, ff = Y1 - Y0 + g * Y1, Y3 - Y0 + hh * Y3, Y0
    end
    local det = a * e - b * d
    if math.abs(det) < 1e-9 then det = 1e-9 end
    data.hx = { (e - ff * hh) / det, (cc * hh - b) / det, (b * ff - cc * e) / det }
    data.hy = { (ff * g - d) / det, (a - cc * g) / det, (cc * d - a * ff) / det }
    data.hz = { (d * hh - e * g) / det, (b * g - a * hh) / det, 1 }
    data.card_w, data.card_h = math.max(rw, 1), math.max(rh, 1)
end

-- animated numbers: the dock sends targets, the filter glides to them with a spring
local ANIM = { "x", "y", "w", "h", "r", "c", "o", "q", "p" }   -- q = shown width (tilt squeezes it), p = tilt

local function spring_step(data, dt)
    if not data.gliding then return false end
    local m, d, k = data.spring_m, data.spring_d, data.spring_k
    local n = math.max(1, math.ceil(dt / 0.004))
    local h = dt / n
    local cur, vel, tgt = data.cur, data.vel, data.tgt
    for _ = 1, n do
        for _, key in ipairs(ANIM) do
            local a = (-k * (cur[key] - tgt[key]) - d * vel[key]) / m
            vel[key] = vel[key] + a * h
            cur[key] = cur[key] + vel[key] * h
        end
    end
    local still = true
    for _, key in ipairs(ANIM) do
        local scale = (key == "o" or key == "c" or key == "p") and 0.002 or 0.05
        if math.abs(cur[key] - tgt[key]) > scale or math.abs(vel[key]) > scale * 4 then still = false end
    end
    if still then
        for _, key in ipairs(ANIM) do cur[key] = tgt[key]; vel[key] = 0 end
        data.gliding = false
    end
    return true
end

local function update(data, s)
    data.mode     = obs.obs_data_get_string(s, "mode")
    local t = data.tgt
    t.x = obs.obs_data_get_double(s, "x")
    t.y = obs.obs_data_get_double(s, "y")
    t.w = obs.obs_data_get_double(s, "w")
    t.h = obs.obs_data_get_double(s, "h")
    t.r = math.max(0, obs.obs_data_get_double(s, "radius"))
    t.c = clamp(obs.obs_data_get_double(s, "curv"), 1, 4)
    t.o = obs.obs_data_get_bool(s, "show") and 1 or 0
    local qw = obs.obs_data_get_double(s, "qw")
    t.q = qw > 0 and qw or t.w
    t.p = clamp(obs.obs_data_get_double(s, "persp"), -0.6, 0.6)
    data.anim     = obs.obs_data_get_bool(s, "anim")
    data.spring_m = clamp(obs.obs_data_get_double(s, "spring_m"), 0.1, 20)
    data.spring_d = clamp(obs.obs_data_get_double(s, "spring_d"), 1, 400)
    data.spring_k = clamp(obs.obs_data_get_double(s, "spring_k"), 10, 2000)
    if not data.anim or not data.started then
        for _, key in ipairs(ANIM) do data.cur[key] = t[key]; data.vel[key] = 0 end
    end
    data.gliding = false
    for _, key in ipairs(ANIM) do
        if data.cur[key] ~= t[key] or data.vel[key] ~= 0 then data.gliding = true end
    end
    data.zoom     = clamp(obs.obs_data_get_double(s, "zoom"), 1, 4)
    data.follow   = obs.obs_data_get_string(s, "follow")          -- off | always | clicks
    data.follow_zoom = clamp(obs.obs_data_get_double(s, "follow_zoom"), 1, 4)
    data.follow_hold = clamp(obs.obs_data_get_double(s, "follow_hold"), 0.5, 10)
    data.rings    = obs.obs_data_get_bool(s, "rings")
    data.ring_cr, data.ring_cg, data.ring_cb = color_to_rgb(obs.obs_data_get_int(s, "ring_color"))
    data.pointer = clamp(obs.obs_data_get_int(s, "pointer"), 0, 4)
    data.custom_icon = data.pointer == 4 and obs.obs_data_get_string(s, "custom_icon") or ""
    data.trail = clamp(obs.obs_data_get_double(s, "trail"), 0, 1)
    data.pan_x = clamp(obs.obs_data_get_double(s, "pan_x"), -1, 1)
    data.pan_y = clamp(obs.obs_data_get_double(s, "pan_y"), -1, 1)
    data.ring_size = clamp(obs.obs_data_get_double(s, "ring_size"), 0, 3)
    if data.ring_size == 0 then data.pointer, data.rings = 0, false end
    data.follow_speed = clamp(obs.obs_data_get_double(s, "follow_speed"), 0.25, 4)
    data.shadow_k = clamp(obs.obs_data_get_double(s, "shadow_k"), 0, 3)
    data.shadow_s = clamp(obs.obs_data_get_double(s, "shadow_s"), 0.2, 4)
    data.border_w = clamp(obs.obs_data_get_double(s, "border_w"), 0.2, 6)
    data.solid_k  = clamp(obs.obs_data_get_double(s, "solid_k"), 0, 4)
    data.rim_a    = clamp(obs.obs_data_get_double(s, "rim_a"), 0, 1)
    data.b_r, data.b_g, data.b_b = color_to_rgb(obs.obs_data_get_int(s, "border_color"))
    data.mon_x    = obs.obs_data_get_double(s, "mon_x")
    data.mon_y    = obs.obs_data_get_double(s, "mon_y")
    data.mon_w    = math.max(1, obs.obs_data_get_double(s, "mon_w"))
    data.mon_h    = math.max(1, obs.obs_data_get_double(s, "mon_h"))
    data.fit      = obs.obs_data_get_string(s, "fit")
    data.mirror   = obs.obs_data_get_bool(s, "mirror")
    data.exposure = clamp(obs.obs_data_get_double(s, "exposure"), 0.2, 3)
    data.contrast = clamp(obs.obs_data_get_double(s, "contrast"), 0.3, 2)
    data.saturation = clamp(obs.obs_data_get_double(s, "saturation"), 0, 2.5)
    data.warmth   = clamp(obs.obs_data_get_double(s, "warmth"), -1.5, 1.5)
    data.tint     = clamp(obs.obs_data_get_double(s, "tint"), -1.5, 1.5)
    data.fade     = clamp(obs.obs_data_get_double(s, "fade"), 0, 1)
    data.glow     = clamp(obs.obs_data_get_double(s, "glow"), 0, 1)
    data.shadow   = obs.obs_data_get_string(s, "shadow")
    data.border   = obs.obs_data_get_string(s, "border")
    data.snake_r, data.snake_g, data.snake_b = color_to_rgb(obs.obs_data_get_int(s, "snake_color"))
    data.snake_thick = clamp(obs.obs_data_get_double(s, "snake_thick"), 2, 16)
    data.snake_glow  = clamp(obs.obs_data_get_double(s, "snake_glow"), 0, 1)
    data.snake_pulse = clamp(obs.obs_data_get_double(s, "snake_pulse"), 0.1, 0.5)
    data.snake_lap   = clamp(obs.obs_data_get_double(s, "snake_lap"), 2, 12)
    data.glass_int   = clamp(obs.obs_data_get_double(s, "glass_int"), 0, 1)
    data.b_pos       = obs.obs_data_get_string(s, "b_pos")
    if data.b_pos == "" and not obs.obs_data_get_bool(s, "glass_out") then data.b_pos = "inside" end   -- v3.9 setting
    data.glass_wk    = clamp(obs.obs_data_get_double(s, "glass_wk"), 0.2, 4)
    data.glass_frost = clamp(obs.obs_data_get_double(s, "glass_frost"), 0, 1)
    data.glass_shine = clamp(obs.obs_data_get_double(s, "glass_shine"), 0, 2)
    data.glass_r, data.glass_g, data.glass_b = color_to_rgb(obs.obs_data_get_int(s, "glass_color"))
    data.snake_base  = clamp(obs.obs_data_get_double(s, "snake_base"), 0, 1)
    data.feather     = clamp(obs.obs_data_get_double(s, "feather"), 0, 1)
    data.corners     = { clamp(obs.obs_data_get_double(s, "corner_tl"), 0, 3), clamp(obs.obs_data_get_double(s, "corner_tr"), 0, 3),
                         clamp(obs.obs_data_get_double(s, "corner_br"), 0, 3), clamp(obs.obs_data_get_double(s, "corner_bl"), 0, 3) }
    data.shadow_d    = clamp(obs.obs_data_get_double(s, "shadow_d"), 0, 4)
    data.sh_r, data.sh_g, data.sh_b = color_to_rgb(obs.obs_data_get_int(s, "shadow_color"))
    data.amb_dim  = clamp(obs.obs_data_get_double(s, "amb_dim"), 0.1, 1.5)
    data.amb_sat  = clamp(obs.obs_data_get_double(s, "amb_sat"), 0, 2)
    data.amb_zoom = clamp(obs.obs_data_get_double(s, "amb_zoom"), 1, 2)
    data.dirty = true
end

f.create = function(settings, source)
    local data = { source = source, W = 0, H = 0, t = 0, vec = obs.vec2(), v4 = obs.vec4(), v3 = obs.vec3(), clear = obs.vec4(),
                   tgt = {}, cur = {}, vel = {} }
    obs.vec4_set(data.clear, 0, 0, 0, 0)
    update(data, settings)
    data.started = true
    return data
end

f.destroy = function(data)
    if data.icon_tex then table.insert(icon_trash, data.icon_tex); data.icon_tex=nil end
    if data.ta ~= nil then table.insert(g_trash, data.ta) end
    if data.tb ~= nil then table.insert(g_trash, data.tb) end
    data.ta, data.tb = nil, nil
end

-- One short-lived hidden capture for an explicit preview request. This never
-- adds the preview to Program. Release even if the dock closes mid-request.
local pending_preview, last_preview, preview_ref, preview_ttl = "", "", nil, 0
----------------------------------------------------------------------
-- Hotkeys. OBS hears the keys and remembers them, the panel does the work.
-- A script cannot call the panel, but OBS tells the panel when the settings
-- of a source change. So a key press travels as "hk_out" on the Studio's
-- background color, which ignores it. The panel changes or asks for keys
-- with "hk_in" on the screen's filter and gets them all back as "hk_keys".
-- Each is wiped once it has been read.
----------------------------------------------------------------------
local HOTKEYS = {   -- id (the same as in studio-hotkeys.js), name in OBS's settings, tell the panel when it is let go
    { "bubble", "Bubble" }, { "persp", "Perspective" }, { "split", "Split" }, { "cam", "Camera only" }, { "screen", "Screen only" },
    { "news", "Presenter" }, { "fabric", "Fabric" }, { "rail", "Sidebar" }, { "stack", "Stack" },
    { "next", "Next layout" }, { "back", "Previous layout" },
    { "me", "Only me (hold to peek)", true }, { "hide", "Hide my webcam (hold to peek)", true },
    { "zoom", "Zoom to the mouse (hold to peek)", true },
    { "corner", "Webcam to the next corner" }, { "size", "Webcam size" }, { "bg", "Next background" },
    { "look1", "Preset 1" }, { "look2", "Preset 2" }, { "look3", "Preset 3" }, { "look4", "Preset 4" }, { "look5", "Preset 5" }, { "look6", "Preset 6" },
}
local hotkey_ids = {}             -- id -> the number OBS gave it
local pressed    = {}             -- "bubble:1" is down, "zoom:0" is let go
local press_nr   = os.time()      -- makes every message different, also after a script reload
local asked      = nil            -- the last "hk_in"
local mail       = nil            -- the source that holds a message
local mail_ticks = 0

local function hotkeys_load(settings)
    for _, h in ipairs(HOTKEYS) do
        local id, tell_up = h[1], h[3]
        hotkey_ids[id] = obs.obs_hotkey_register_frontend("obimo." .. id, "Obimo: " .. h[2], function(down)
            if down or tell_up then pressed[#pressed + 1] = id .. (down and ":1" or ":0") end
        end)
        local keys = obs.obs_data_get_array(settings, "hk_" .. id)
        obs.obs_hotkey_load(hotkey_ids[id], keys)
        obs.obs_data_array_release(keys)
    end
end

-- Puts the keys of every action into an OBS data object.
local function hotkeys_write(data, prefix)
    for id, number in pairs(hotkey_ids) do
        local keys = obs.obs_hotkey_save(number)
        obs.obs_data_set_array(data, prefix .. id, keys)
        obs.obs_data_array_release(keys)
    end
end

local function hotkeys_change(json)
    local set = obs.obs_data_create_from_json(json)
    if set == nil then return end
    for id, number in pairs(hotkey_ids) do
        if obs.obs_data_has_user_value(set, id) then
            local keys = obs.obs_data_get_array(set, id)
            obs.obs_hotkey_load(number, keys)
            obs.obs_data_array_release(keys)
        end
    end
    obs.obs_data_release(set)
end

local function wipe_mail()
    local settings = obs.obs_source_get_settings(mail)
    obs.obs_data_erase(settings, "hk_out")
    obs.obs_data_erase(settings, "hk_keys")
    obs.obs_data_release(settings)
    obs.obs_source_release(mail)
    mail = nil
end

-- Nothing happens here until a key is pressed or the panel asks.
local function hotkeys_tick()
    if #pressed == 0 and asked == nil then
        if mail then
            mail_ticks = mail_ticks + 1
            if mail_ticks > 1 then wipe_mail() end    -- OBS passes a change on within one tick
        end
        return
    end
    if mail then wipe_mail() end
    local out = obs.obs_data_create()
    if #pressed > 0 then
        press_nr = press_nr + 1
        obs.obs_data_set_string(out, "hk_out", press_nr .. " " .. table.concat(pressed, " "))
        pressed = {}
    end
    if asked then
        hotkeys_change(asked)
        asked = nil
        local all = obs.obs_data_create()
        hotkeys_write(all, "")
        obs.obs_data_set_string(out, "hk_keys", obs.obs_data_get_json(all))
        obs.obs_data_release(all)
    end
    mail, mail_ticks = obs.obs_get_source_by_name("Studio BG Colour"), 0
    if mail then obs.obs_source_update(mail, out) end
    obs.obs_data_release(out)
end

local function release_preview()
    if preview_ref then
        obs.obs_source_dec_showing(preview_ref)
        obs.obs_source_release(preview_ref)
        preview_ref = nil
    end
end
function script_tick(seconds)
    hotkeys_tick()
    if pending_preview ~= last_preview then
        last_preview = pending_preview
        release_preview()
        if last_preview:match("^Obimo preview %d+$") then
            local src = obs.obs_get_source_by_name(last_preview)
            if src then
                local kind = obs.obs_source_get_unversioned_id(src)
                if kind == "window_capture" or kind == "monitor_capture" then
                    preview_ref, preview_ttl = src, 3.5
                    obs.obs_source_inc_showing(src)
                else
                    obs.obs_source_release(src)
                end
            end
        end
    end
    if preview_ref then
        preview_ttl = preview_ttl - seconds
        if preview_ttl <= 0 then release_preview() end
    end
end
function script_unload()
    release_preview()
    if mail then wipe_mail() end
end
function script_save(settings)
    hotkeys_write(settings, "hk_")
end
f.update = function(data, settings)
    if obs.obs_data_has_user_value(settings,"bc_preview") then
        pending_preview = obs.obs_data_get_string(settings, "bc_preview")
    end
    if obs.obs_data_has_user_value(settings, "hk_in") then
        asked = obs.obs_data_get_string(settings, "hk_in")
        obs.obs_data_erase(settings, "hk_in")
    end
    update(data, settings)
end

f.get_defaults = function(s)
    obs.obs_data_set_default_string(s, "mode", "frame")
    obs.obs_data_set_default_double(s, "radius", 16)
    obs.obs_data_set_default_double(s, "curv", 1)
    obs.obs_data_set_default_bool(s, "show", true)
    obs.obs_data_set_default_bool(s, "anim", true)
    obs.obs_data_set_default_string(s, "follow", "off")
    obs.obs_data_set_default_int(s, "ring_color", 0xFFFFFFFF)
    obs.obs_data_set_default_int(s, "pointer", 0)
    obs.obs_data_set_default_double(s, "trail", 0)
    obs.obs_data_set_default_double(s, "pan_x", 0)
    obs.obs_data_set_default_double(s, "pan_y", 0)
    obs.obs_data_set_default_double(s, "ring_size", 1)
    obs.obs_data_set_default_double(s, "follow_speed", 1)
    obs.obs_data_set_default_double(s, "shadow_k", 1)
    obs.obs_data_set_default_double(s, "shadow_s", 1)
    obs.obs_data_set_default_double(s, "border_w", 1)
    obs.obs_data_set_default_double(s, "solid_k", 1)
    obs.obs_data_set_default_double(s, "rim_a", 0.35)
    obs.obs_data_set_default_int(s, "border_color", 0xFF000000)
    obs.obs_data_set_default_double(s, "follow_zoom", 1.8)
    obs.obs_data_set_default_double(s, "follow_hold", 2.5)
    obs.obs_data_set_default_double(s, "mon_w", 1920)
    obs.obs_data_set_default_double(s, "mon_h", 1080)
    obs.obs_data_set_default_double(s, "spring_m", 1)
    obs.obs_data_set_default_double(s, "spring_d", 50)
    obs.obs_data_set_default_double(s, "spring_k", 400)
    obs.obs_data_set_default_double(s, "zoom", 1)
    obs.obs_data_set_default_string(s, "fit", "cover")
    obs.obs_data_set_default_double(s, "exposure", 1)
    obs.obs_data_set_default_double(s, "contrast", 1)
    obs.obs_data_set_default_double(s, "saturation", 1)
    obs.obs_data_set_default_string(s, "shadow", "subtle")
    obs.obs_data_set_default_string(s, "border", "none")
    obs.obs_data_set_default_int(s, "snake_color", 0xFFFF8969)
    obs.obs_data_set_default_double(s, "snake_thick", 5)
    obs.obs_data_set_default_double(s, "snake_glow", 0.3)
    obs.obs_data_set_default_double(s, "snake_pulse", 0.4)
    obs.obs_data_set_default_double(s, "snake_lap", 5)
    obs.obs_data_set_default_double(s, "glass_int", 0.7)
    obs.obs_data_set_default_bool(s, "glass_out", true)
    obs.obs_data_set_default_string(s, "b_pos", "")
    obs.obs_data_set_default_double(s, "glass_wk", 1)
    obs.obs_data_set_default_double(s, "glass_frost", 0.55)
    obs.obs_data_set_default_double(s, "glass_shine", 1)
    obs.obs_data_set_default_int(s, "glass_color", 0xFFFFFFFF)
    obs.obs_data_set_default_double(s, "snake_base", 0.1)
    obs.obs_data_set_default_double(s, "feather", 0.25)
    for _, k in ipairs({ "corner_tl", "corner_tr", "corner_br", "corner_bl" }) do obs.obs_data_set_default_double(s, k, 1) end
    obs.obs_data_set_default_double(s, "shadow_d", 1)
    obs.obs_data_set_default_int(s, "shadow_color", 0xFF000000)
    obs.obs_data_set_default_double(s, "amb_dim", 0.6)
    obs.obs_data_set_default_double(s, "amb_sat", 1.2)
    obs.obs_data_set_default_double(s, "amb_zoom", 1.15)
end

f.get_properties = function(data)
    local props = obs.obs_properties_create()
    obs.obs_properties_add_text(props, "info", "Set in Obimo.", obs.OBS_TEXT_INFO)
    return props
end

f.get_width  = function(data) return data.W end
f.get_height = function(data) return data.H end

-- cursor follow: zoom in on the mouse and keep it in view, gliding like a camera operator
local function follow_step(data, dt)
    local want_z, want_x, want_y = 1, 0.5, 0.5
    data.ptr_active = false
    if (data.follow == "always" or data.follow == "clicks" or data.rings or (data.pointer or 0) > 0) and data.mode == "frame" then
        local mx, my, down = mouse_read()
        if mx ~= nil then
            local u = (mx - data.mon_x) / data.mon_w   -- (u, v: cursor on the captured screen, 0..1)
            local v = (my - data.mon_y) / data.mon_h
            local inside = u >= 0 and u <= 1 and v >= 0 and v <= 1
            if inside and (data.pointer or 0) > 0 then
                data.ptr_active = true
                data.ptr_x, data.ptr_y = u, v
                local lag = data.trail > 0 and math.exp(-dt / (0.22 * data.trail)) or 0
                data.tail_x = u + ((data.tail_x or u) - u) * lag
                data.tail_y = v + ((data.tail_y or v) - v) * lag
            end
            if down and not data.was_down and inside then
                data.click_t, data.click_u, data.click_v = data.t, u, v
            end
            data.was_down = down
            local zoomed = (data.follow == "always" and inside)
                or (data.follow == "clicks" and data.t - (data.click_t or -100) < data.follow_hold)
            if zoomed then
                want_z = data.follow_zoom
                -- the view only moves once the cursor leaves its calm middle part
                local half = 0.5 / want_z
                local cx, cy = data.fx_t or u, data.fy_t or v
                local calm = half * 0.45
                if u < cx - calm then cx = u + calm elseif u > cx + calm then cx = u - calm end
                if v < cy - calm then cy = v + calm elseif v > cy + calm then cy = v - calm end
                want_x, want_y = clamp(cx, half, 1 - half), clamp(cy, half, 1 - half)
            end
        end
    end
    if not data.ptr_active then data.tail_x, data.tail_y = nil, nil end
    data.fx_t, data.fy_t = want_x, want_y
    -- a soft, critically damped spring: no overshoot, about half a second
    data.fz, data.fx, data.fy = data.fz or 1, data.fx or 0.5, data.fy or 0.5
    data.fvz, data.fvx, data.fvy = data.fvz or 0, data.fvx or 0, data.fvy or 0
    if data.fz == want_z and data.fx == want_x and data.fy == want_y
        and data.fvz == 0 and data.fvx == 0 and data.fvy == 0 then return false end
    local sp = data.follow_speed or 1
    local kz, kx = 90 * sp, 60 * sp
    local dz, dx = 2 * math.sqrt(kz), 2 * math.sqrt(kx)        -- always critically damped: no wobble
    local n = math.max(1, math.ceil(dt / 0.004)); local h = dt / n
    for _ = 1, n do
        data.fvz = data.fvz + (-kz * (data.fz - want_z) - dz * data.fvz) * h; data.fz = data.fz + data.fvz * h
        data.fvx = data.fvx + (-kx * (data.fx - want_x) - dx * data.fvx) * h; data.fx = data.fx + data.fvx * h
        data.fvy = data.fvy + (-kx * (data.fy - want_y) - dx * data.fvy) * h; data.fy = data.fy + data.fvy * h
    end
    -- arrived: under a tenth of a pixel at 4K, so stop here
    local near = 0.00002
    if math.abs(data.fz - want_z) < near and math.abs(data.fx - want_x) < near and math.abs(data.fy - want_y) < near
        and math.abs(data.fvz) < near * 4 and math.abs(data.fvx) < near * 4 and math.abs(data.fvy) < near * 4 then
        data.fz, data.fx, data.fy = want_z, want_x, want_y
        data.fvz, data.fvx, data.fvy = 0, 0, 0
    end
    return true
end

f.video_tick = function(data, seconds)
    data.t = data.t + seconds
    local dt = math.min(seconds, 0.1)
    local glided = spring_step(data, dt)
    local followed = follow_step(data, dt)
    local W, H = input_size(data)
    local ring = (data.ring_a or 0) > 0 or data.t - (data.click_t or -10) < 0.55
    if data.dirty or glided or followed or ring or W ~= data.W or H ~= data.H then
        data.dirty = false
        compute(data, W, H)
    end
end

local function set_common(data)
    local p, v = g_p, data.vec
    obs.vec2_set(v, data.W, data.H); obs.gs_effect_set_vec2(p.out_size, v)
end

local function render_frame(data, fx)
    local c = data.cur
    local op = clamp(c.o, 0, 1)
    if c.w < 2 or c.h < 2 or op < 0.002 then return end      -- hidden: draw nothing at all
    if not obs.obs_source_process_filter_begin(data.source, obs.GS_RGBA, obs.OBS_NO_DIRECT_RENDERING) then return end
    local p, v, v4, v3 = g_p, data.vec, data.v4, data.v3
    set_common(data)
    obs.gs_effect_set_float(p.opacity, op)
    obs.vec4_set(v4, data.ring_x or 0, data.ring_y or 0, data.ring_r or 0, data.ring_a or 0); obs.gs_effect_set_vec4(p.ring, v4)
    obs.gs_effect_set_float(p.ring_w, data.ring_w or 1)
    local texture = cursor_texture(data)
    obs.gs_effect_set_texture(p.custom_icon, texture)
    if data.ptr_active and (data.uv_sx or 0) > 0 and (data.uv_sy or 0) > 0 then
        obs.vec4_set(v4, (data.ptr_x - data.uv_ox) / data.uv_sx, (data.ptr_y - data.uv_oy) / data.uv_sy,
            (data.pointer == 4 and not texture) and 2 or data.pointer, data.u * data.ring_size)
        obs.vec2_set(v, (data.tail_x - data.uv_ox) / data.uv_sx, (data.tail_y - data.uv_oy) / data.uv_sy)
    else
        obs.vec4_set(v4, 0, 0, 0, 1)
        obs.vec2_set(v, 0, 0)
    end
    obs.gs_effect_set_vec4(p.ptr_head, v4)
    obs.gs_effect_set_vec2(p.ptr_tail, v)
    obs.vec2_set(v, data.card_w or 1, data.card_h or 1); obs.gs_effect_set_vec2(p.card, v)
    local hx, hy, hz = data.hx or { 1, 0, 0 }, data.hy or { 0, 1, 0 }, data.hz or { 0, 0, 1 }
    obs.vec3_set(v3, hx[1], hx[2], hx[3]); obs.gs_effect_set_vec3(p.hx, v3)
    obs.vec3_set(v3, hy[1], hy[2], hy[3]); obs.gs_effect_set_vec3(p.hy, v3)
    obs.vec3_set(v3, hz[1], hz[2], hz[3]); obs.gs_effect_set_vec3(p.hz, v3)
    obs.vec3_set(v3, data.ring_cr or 1, data.ring_cg or 1, data.ring_cb or 1); obs.gs_effect_set_vec3(p.ring_rgb, v3)
    obs.vec3_set(v3, data.b_r or 0, data.b_g or 0, data.b_b or 0); obs.gs_effect_set_vec3(p.b_rgb, v3)
    obs.gs_effect_set_float(p.rim_a, data.rim_a or 0.35)
    obs.vec2_set(v, data.uv_ox or 0, data.uv_oy or 0); obs.gs_effect_set_vec2(p.uv_offset, v)
    obs.vec2_set(v, data.uv_sx or 1, data.uv_sy or 1); obs.gs_effect_set_vec2(p.uv_scale, v)
    obs.vec2_set(v, data.step_x or 0, data.step_y or 0); obs.gs_effect_set_vec2(p.src_step, v)
    obs.gs_effect_set_float(p.ss_on, data.ss_on or 0)
    obs.gs_effect_set_float(p.mirror, data.mirror and 1 or 0)
    obs.gs_effect_set_float(p.radius, math.max(0, c.r))
    local ck = data.corners or { 1, 1, 1, 1 }
    obs.vec4_set(v4, ck[1], ck[2], ck[3], ck[4]); obs.gs_effect_set_vec4(p.corners, v4)
    obs.gs_effect_set_float(p.curv_n, 2 * clamp(c.c, 1, 4))
    obs.gs_effect_set_float(p.max_pad, data.max_pad or 2)
    obs.gs_effect_set_float(p.exposure, data.exposure)
    obs.gs_effect_set_float(p.contrast, data.contrast)
    obs.gs_effect_set_float(p.saturation, data.saturation)
    obs.gs_effect_set_float(p.warmth, data.warmth)
    obs.gs_effect_set_float(p.tint, data.tint)
    obs.gs_effect_set_float(p.fade, data.fade)
    obs.gs_effect_set_float(p.glow, data.glow)
    local a, b = data.sh1 or { 0, 1, 0, 0 }, data.sh2 or { 0, 1, 0, 0 }
    obs.vec4_set(v4, a[1], a[2], a[3], a[4]); obs.gs_effect_set_vec4(p.sh1, v4)
    obs.vec4_set(v4, b[1], b[2], b[3], b[4]); obs.gs_effect_set_vec4(p.sh2, v4)
    obs.gs_effect_set_float(p.btype, BORDERS[data.border] or 0)
    obs.gs_effect_set_float(p.rim_w, data.rim_px or 0)
    obs.gs_effect_set_float(p.outline_w, data.outline_px or 0)
    obs.vec2_set(v, data.solid_dx or 0, data.solid_dy or 0); obs.gs_effect_set_vec2(p.solid_off, v)
    obs.vec3_set(v3, data.snake_r, data.snake_g, data.snake_b); obs.gs_effect_set_vec3(p.snake_rgb, v3)
    obs.gs_effect_set_float(p.snake_thick, data.snake_px or 5)
    obs.gs_effect_set_float(p.snake_glow, data.snake_glow)
    obs.gs_effect_set_float(p.snake_len, data.snake_pulse)
    obs.gs_effect_set_float(p.snake_phase, (data.t / data.snake_lap) % 1)
    obs.gs_effect_set_float(p.glass_w, data.glass_px or 10)
    obs.gs_effect_set_float(p.glass_refr, data.glass_refr or 1)
    obs.gs_effect_set_float(p.glass_rain, data.glass_rain or 0)
    obs.gs_effect_set_float(p.b_pos, data.b_pos_v or 1)
    obs.gs_effect_set_float(p.feather, data.feather_px or 1.5)
    obs.gs_effect_set_float(p.glass_frost, data.glass_frost or 0.55)
    obs.gs_effect_set_float(p.glass_shine, data.glass_shine or 1)
    obs.vec3_set(v3, data.glass_r or 1, data.glass_g or 1, data.glass_b or 1); obs.gs_effect_set_vec3(p.glass_rgb, v3)
    obs.vec3_set(v3, data.sh_r or 0, data.sh_g or 0, data.sh_b or 0); obs.gs_effect_set_vec3(p.sh_rgb, v3)
    obs.gs_effect_set_float(p.snake_base, data.snake_base or 0.1)
    obs.obs_source_process_filter_tech_end(data.source, fx, data.W, data.H, "Frame")
end

local function render_ambient(data, fx)
    local W, H = data.W, data.H
    local aw, ah = math.max(2, math.floor(W / 8)), math.max(2, math.floor(H / 8))
    local bw, bh = math.max(2, math.floor(W / 32)), math.max(2, math.floor(H / 32))
    if data.ta == nil or data.aw ~= aw or data.ah ~= ah then
        if data.ta ~= nil then obs.gs_texrender_destroy(data.ta) end
        if data.tb ~= nil then obs.gs_texrender_destroy(data.tb) end
        data.ta = obs.gs_texrender_create(obs.GS_RGBA, obs.GS_ZS_NONE)
        data.tb = obs.gs_texrender_create(obs.GS_RGBA, obs.GS_ZS_NONE)
        data.aw, data.ah = aw, ah
    end
    local p, v = g_p, data.vec

    -- 1: the picture, 8x smaller (OBS draws the helper scene first, then we shrink it)
    if not obs.obs_source_process_filter_begin(data.source, obs.GS_RGBA, obs.OBS_NO_DIRECT_RENDERING) then return end
    obs.gs_texrender_reset(data.ta)
    if not obs.gs_texrender_begin(data.ta, aw, ah) then return end
    obs.gs_ortho(0, W, 0, H, -100, 100)
    obs.gs_clear(obs.GS_CLEAR_COLOR, data.clear, 0, 0)
    obs.gs_blend_state_push()
    obs.gs_blend_function(obs.GS_BLEND_ONE, obs.GS_BLEND_ZERO)
    obs.vec2_set(v, 8 / W, 8 / H); obs.gs_effect_set_vec2(p.src_step, v)
    obs.obs_source_process_filter_tech_end(data.source, fx, W, H, "Down")
    obs.gs_blend_state_pop()
    obs.gs_texrender_end(data.ta)

    -- 2: 4x smaller again
    local ta = obs.gs_texrender_get_texture(data.ta)
    obs.gs_texrender_reset(data.tb)
    if obs.gs_texrender_begin(data.tb, bw, bh) then
        obs.gs_ortho(0, aw, 0, ah, -100, 100)
        obs.gs_clear(obs.GS_CLEAR_COLOR, data.clear, 0, 0)
        obs.gs_blend_state_push()
        obs.gs_blend_function(obs.GS_BLEND_ONE, obs.GS_BLEND_ZERO)
        obs.gs_effect_set_texture(p.image, ta)
        obs.vec2_set(v, 4 / aw, 4 / ah); obs.gs_effect_set_vec2(p.src_step, v)
        while obs.gs_effect_loop(fx, "Down") do obs.gs_draw_sprite(ta, 0, aw, ah) end
        obs.gs_blend_state_pop()
        obs.gs_texrender_end(data.tb)
    end

    -- 3: blurred, zoomed and dimmed, over the whole canvas
    local tb = obs.gs_texrender_get_texture(data.tb)
    obs.gs_effect_set_texture(p.image, tb)
    obs.vec2_set(v, 1 / bw, 1 / bh); obs.gs_effect_set_vec2(p.texel, v)
    obs.gs_effect_set_float(p.amb_dim, data.amb_dim)
    obs.gs_effect_set_float(p.amb_sat, data.amb_sat)
    obs.gs_effect_set_float(p.amb_zoom, data.amb_zoom)
    while obs.gs_effect_loop(fx, "Ambient") do obs.gs_draw_sprite(tb, 0, W, H) end
end

f.video_render = function(data, effect)
    local fx = ensure_fx()
    if fx == nil or data.W <= 0 or data.H <= 0 then
        obs.obs_source_skip_video_filter(data.source)
        return
    end
    empty_trash()
    if data.mode == "ambient" then render_ambient(data, fx) else render_frame(data, fx) end
end

----------------------------------------------------------------------
-- Script entry points
----------------------------------------------------------------------

local function panel_url()
    return "file:///" .. (script_path():gsub("\\", "/"):gsub(" ", "%%20")) .. "obimo.html"
end

function script_description()
    return [[
<h2>Obimo v]] .. VERSION .. [[</h2>
<p>Your screen in a soft frame on a background, with your camera.</p>
<p>Open Obimo once: <b>Docks &gt; Custom Browser Docks</b>, type a name, and paste the address below.</p>
]]
end

function script_properties()
    local props = obs.obs_properties_create()
    obs.obs_properties_add_text(props, "panel_url", "Obimo address", obs.OBS_TEXT_DEFAULT)
    return props
end

-- Hand OBS's own WebSocket settings to the Studio panel, so the panel
-- connects by itself and nobody has to type a host or password.
-- Writes obimo-connection.js next to this script; the panel loads it.
-- That file holds the WebSocket password: never share or commit it.
-- Returns true once the WebSocket server is on.
local last_connection = nil
local function write_dock_connection()
    local appdata = os.getenv("APPDATA")
    if appdata == nil then return true end
    local enabled = false
    local out = obs.obs_data_create()
    local cfg = obs.obs_data_create_from_json_file(appdata .. "/obs-studio/plugin_config/obs-websocket/config.json")
    if cfg ~= nil then
        obs.obs_data_set_bool(out, "found", true)
        enabled = obs.obs_data_get_bool(cfg, "server_enabled")
        obs.obs_data_set_bool(out, "enabled", enabled)
        obs.obs_data_set_int(out, "port", obs.obs_data_get_int(cfg, "server_port"))
        obs.obs_data_set_bool(out, "auth", obs.obs_data_get_bool(cfg, "auth_required"))
        obs.obs_data_set_string(out, "password", obs.obs_data_get_string(cfg, "server_password"))
        obs.obs_data_release(cfg)
    else
        obs.obs_data_set_bool(out, "found", false)
    end
    obs.obs_data_set_string(out, "dir", script_path())   -- where the backgrounds are
    -- The dock works only in the scene collection this script belongs to.
    obs.obs_data_set_string(out, "collection", obs.obs_frontend_get_current_scene_collection() or "")
    local json = obs.obs_data_get_json(out)
    obs.obs_data_release(out)
    if json == last_connection then return enabled end
    local f = io.open(script_path() .. "obimo-connection.js", "w")
    if f ~= nil then
        f:write("window.OBIMO_CONN = " .. json .. ";\n")
        f:close()
        last_connection = json
    else
        obs.script_log(obs.LOG_WARNING, "[Obimo] Could not write obimo-connection.js")
    end
    return enabled
end

-- Someone setting Studio up turns the server on while the dock is waiting.
-- Look again until it is on, then stop, so nothing runs during a recording.
local function wait_for_server()
    if write_dock_connection() then obs.timer_remove(wait_for_server) end
end

function script_load(settings)
    obs.obs_data_set_string(settings, "panel_url", panel_url())
    obs.obs_register_source(f)
    hotkeys_load(settings)
    if not write_dock_connection() then obs.timer_add(wait_for_server, 2000) end
end
